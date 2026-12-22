"""MCP 工程与参考资料上传、图片与产物下载的 HTTP 传输入口。"""

import asyncio

from fastmcp import FastMCP
from starlette.requests import Request
from starlette.responses import FileResponse, JSONResponse

from app.mcp.auth import ClientTokenVerifier, MCPClient
from app.mcp.downloads import HEADER, DownloadTickets
from app.mcp.task_tools import image_job_record
from app.mcp.uploads import HEADER as UPLOAD_HEADER, InvalidUploadTicket, UploadKind, UploadTickets
from app.services.image_jobs import ImageJobs
from app.services.workflow import engine, model_runtime, project_imports, reference_inputs, remote, writeback_store


def register_transport(server: FastMCP, verifier: ClientTokenVerifier, image_jobs: ImageJobs, tickets: DownloadTickets,
                       uploads: UploadTickets) -> None:
    """文件接口独立于工具请求，复用服务的令牌校验器和单图作业表。"""

    async def http_token(request: Request):
        """文件接口与调用记录共用一次身份校验，只将已验证的客户端标识交给监控。"""
        scheme, _, credential = request.headers.get("authorization", "").partition(" ")
        token = await verifier.verify_token(credential) if scheme.lower() == "bearer" and credential else None
        if token:
            request.state.mcp_client = token.client_id
        return token

    async def download_identity(request: Request, resource: tuple[str, ...]) -> tuple[MCPClient | None, str | None]:
        """单文件凭据仅用于指定下载。每次用最新授权重新检查，拒绝混用两种身份。"""
        values = request.headers.getlist(HEADER)
        if not values:
            token = await http_token(request)
            return (verifier.clients[token.client_id] if token else None), None
        if len(values) != 1 or "authorization" in request.headers:
            return None, None
        grant = tickets.lookup(values[0], resource)
        if not grant or grant.client_id not in verifier.clients:
            return None, None
        request.state.mcp_client = grant.client_id
        return verifier.clients[grant.client_id], grant.sha256

    def download_denied() -> JSONResponse:
        return JSONResponse({"error": "需要有效的 MCP Bearer 或该文件的临时下载头。临时凭据过期后请重新查询。"},
                            status_code=401, headers={"WWW-Authenticate": "Bearer", "Cache-Control": "no-store"})

    async def upload(request: Request, kind: UploadKind) -> JSONResponse:
        """长期 Bearer 和单文件临时授权互斥。校验身份后始终沿用原有流式校验、配额及归档。"""
        headers = {"Cache-Control": "no-store"}
        params = request.query_params
        filename, request_id = params.get("filename", ""), params.get("request_id", "")
        project = kind == "project"
        limit = project_imports.MAX_UPLOAD_BYTES if project else reference_inputs.MAX_UPLOAD_BYTES
        credentials = request.headers.getlist(UPLOAD_HEADER)
        denied = JSONResponse({"error": "需要有效的 MCP Bearer 或临时上传授权。过期请用原参数重新调用 get_upload_info。"},
                              status_code=401, headers={**headers, "WWW-Authenticate": "Bearer"})
        if HEADER in request.headers or len(credentials) > 1 or len(request.headers.getlist("authorization")) > 1:
            return denied
        if credentials and "authorization" in request.headers:
            return denied

        async def save(client_id, expected=None):
            if project:
                return await project_imports.upload_project(
                    engine.ROOT, "mcp:" + client_id, filename, request_id, request.stream(), expected=expected)
            return await reference_inputs.upload_reference(
                engine.ROOT, client_id, filename, request_id, request.stream(), expected=expected)

        try:
            content_length = request.headers.get("content-length")
            length = int(content_length) if content_length is not None else None
            if length is not None and length > limit:
                message = "工程ZIP超过500MB限制" if project else "参考文件超过64MB限制"
                return JSONResponse({"error": message}, status_code=413, headers=headers)
            if credentials:
                check = params.get("check") == "1"
                with uploads.authorize(credentials[0], kind, verifier, check=check) as grant:
                    request.state.mcp_client = grant.client.client_id
                    if check:
                        if length or set(params) != {"check"}:
                            raise ValueError("核对临时授权时仅发送空请求")
                        return JSONResponse(grant.metadata(), headers=headers)
                    if (params.getlist("filename") != [grant.filename] or params.getlist("request_id") != [grant.request_id]
                            or (length is not None and length != grant.expected.size_bytes)):
                        raise ValueError("文件名、请求标识或字节数与临时授权不符，请使用原文件和返回的参数")
                    result = await save(grant.client.client_id, grant.expected)
            else:
                token = await http_token(request)
                if token is None:
                    return denied
                if not verifier.clients[token.client_id].can_create_projects:
                    return JSONResponse({"error": "当前客户端无权上传"}, status_code=403, headers=headers)
                result = await save(token.client_id)
            return JSONResponse(result, headers=headers)
        except InvalidUploadTicket:
            return denied
        except PermissionError:
            return JSONResponse({"error": "工厂存储拒绝访问，请联系维护人员检查上传目录权限"}, status_code=403, headers=headers)
        except (ValueError, FileNotFoundError) as error:
            return JSONResponse({"error": model_runtime.safe_error(error)}, status_code=409, headers=headers)

    @server.custom_route("/projects/upload", methods=["POST"])
    async def upload_project(request: Request):
        """上传已有游戏工程 ZIP，供后续检查和导入。"""
        return await upload(request, "project")

    @server.custom_route("/projects/{upload_id}/source.zip", methods=["GET"])
    async def download_original(request: Request):
        """使用签收工程的同一 MCP 身份下载冻结的运行包或可编辑工程。"""
        headers = {"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"}
        token = await http_token(request)
        if token is None:
            return JSONResponse({"error": "需要有效的 Bearer 令牌"}, status_code=401,
                                headers={**headers, "WWW-Authenticate": "Bearer"})
        try:
            # 上传者失去工程权限后，原下载链接随之失效。项目白名单无权代领他人的 ZIP。
            if not verifier.clients[token.client_id].can_create_projects:
                raise PermissionError
            filename, path = await asyncio.to_thread(
                project_imports.original_file, engine.ROOT, "mcp:" + token.client_id, request.path_params["upload_id"])
            return FileResponse(path, filename=filename, media_type="application/zip", headers=headers)
        except PermissionError:
            return JSONResponse({"error": "无权访问该工程 ZIP"}, status_code=403, headers=headers)
        except FileNotFoundError:
            return JSONResponse({"error": "工程 ZIP 不存在"}, status_code=404, headers=headers)
        except ValueError as error:
            return JSONResponse({"error": model_runtime.safe_error(error)}, status_code=409, headers=headers)

    @server.custom_route("/references/upload", methods=["POST"])
    async def upload_reference(request: Request):
        """上传参考资料并取得当前客户端专属的引用路径。"""
        return await upload(request, "reference")

    @server.custom_route("/image-jobs/{job_id}/image", methods=["GET"])
    async def download_job_image(request: Request):
        """只交付同一调用方已完成的 PNG，重新检查项目授权，不公开任何工作区路径。"""
        headers = {"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"}
        job_id = request.path_params["job_id"]
        client, expected = await download_identity(request, ("image", job_id))
        if client is None:
            return download_denied()
        try:
            await asyncio.to_thread(image_job_record, image_jobs, client, job_id)
            record, path = await asyncio.to_thread(image_jobs.file, job_id, client.client_id)
            if expected is not None and record["sha256"] != expected:
                raise ValueError("图片已变化，请重新查询")
            return FileResponse(path, filename=f"{job_id}.png", media_type="image/png", headers=headers)
        except PermissionError:
            return JSONResponse({"error": "无权访问该图片"}, status_code=403, headers=headers)
        except FileNotFoundError:
            return JSONResponse({"error": "图片不存在"}, status_code=404, headers=headers)
        except ValueError as error:
            return JSONResponse({"error": model_runtime.safe_error(error)}, status_code=409, headers=headers)

    @server.custom_route("/unity-writebacks/{project_id}/{receipt_id}/{filename}", methods=["GET"])
    async def download_unity_writeback(request: Request):
        """逐次重查项目授权，只交付该隔离项目回执登记的固定种类附件。"""
        from app.services.workflow import unity_writeback
        headers = {"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"}
        token = await http_token(request)
        if token is None:
            return JSONResponse({"error": "需要有效的 Bearer 令牌"}, status_code=401,
                                headers={**headers, "WWW-Authenticate": "Bearer"})
        project_id = request.path_params["project_id"]
        filename = request.path_params["filename"]
        try:
            remote.require_project(project_id, verifier.clients[token.client_id].project_ids)
            if filename not in writeback_store.ARTIFACTS:
                raise FileNotFoundError
            path = await asyncio.to_thread(unity_writeback.artifact, project_id, request.path_params["receipt_id"], filename)
            media_type = "application/json" if filename.endswith(".json") else "application/zip"
            return FileResponse(path, filename=filename, media_type=media_type, headers=headers)
        except PermissionError:
            return JSONResponse({"error": "无权访问该项目"}, status_code=403, headers=headers)
        except FileNotFoundError:
            return JSONResponse({"error": "换皮回执或产物不存在"}, status_code=404, headers=headers)
        except ValueError as error:
            return JSONResponse({"error": model_runtime.safe_error(error)}, status_code=409, headers=headers)

    @server.custom_route("/artifacts/{run_id}/{artifact_id}", methods=["GET"])
    async def download_artifact(request: Request):
        """按运行和产物标识下载当前客户端有权读取的文件。"""
        run_id, artifact_id = request.path_params["run_id"], request.path_params["artifact_id"]
        client, expected = await download_identity(request, ("artifact", run_id, artifact_id))
        if client is None:
            return download_denied()
        try:
            # 大型 ZIP 下载前的完整性校验放在线程中，其他客户端仍可查看任务进度。
            artifact, path = await asyncio.to_thread(remote.artifact_file, run_id, artifact_id, client.project_ids)
            if expected is not None and artifact["sha256"] != expected:
                raise ValueError("产物已变化，请重新查询")
            # 下载始终作为附件；HTML、SVG 等产物不在服务自身源下执行。
            return FileResponse(path, filename=artifact["name"], media_type="application/octet-stream",
                                headers={"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"})
        except PermissionError:
            return JSONResponse({"error": "无权访问该项目"}, status_code=403)
        except FileNotFoundError:
            return JSONResponse({"error": "产物不存在"}, status_code=404)
        except ValueError as error:
            return JSONResponse({"error": str(error)}, status_code=409)
