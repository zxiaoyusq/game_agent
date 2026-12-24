"""图片服务协议回归：只替代HTTP出口，校验生成、编辑、认证和错误脱敏。"""

import base64
import os
import runpy
import ssl
import unittest
from unittest.mock import AsyncMock, patch

import httpcore
import httpx

from app import config
from app.services import art_image


class ImageProviderTests(unittest.IsolatedAsyncioTestCase):
    def test_himodels_defaults_keep_both_older_models_available(self):
        """按启动时的配置读取逻辑验证默认值，避免覆盖测试进程已导入的配置。"""
        env = {"IMAGE_PROVIDER": "openai", "IMAGE_API_BASE_URL": "https://api.himodels.ai/v1",
               "IMAGE_API_KEY": "image-fixture", "IMAGE_API_PROXY_URL": "unix:///service/image.sock"}
        with patch.dict(os.environ, env, clear=True):
            values = runpy.run_path(config.__file__)
            with patch.multiple(art_image, **{k: values[k] for k in env},
                                IMAGE_MODEL=values["IMAGE_MODEL"], IMAGE_AVAILABLE_MODELS=values["IMAGE_AVAILABLE_MODELS"]):
                self.assertEqual(art_image.model_candidates(), ["gpt-image-2.6-flare", "gpt-image-2.5-flare", "gpt-image-2"])
                self.assertEqual(art_image.model_candidates("gpt-image-2"), ["gpt-image-2"])
                self.assertNotIn("image.sock", str(art_image.model_catalog()))
            os.environ["IMAGE_API_BASE_URL"] = "https://other.invalid/v1"
            other = runpy.run_path(config.__file__)
            self.assertEqual((other["IMAGE_MODEL"], other["IMAGE_AVAILABLE_MODELS"]), ("gpt-image-2", ()))

    async def test_unix_tunnel_retains_gateway_tls_and_never_retries_direct(self):
        """只拦截拨号和握手，实测两种请求使用同一套接字并校验原网关证书。"""
        stream = AsyncMock()
        stream.start_tls.side_effect = httpcore.ConnectError("模拟专用套接字连接中断")
        with patch.multiple(art_image, IMAGE_PROVIDER="openai", IMAGE_API_BASE_URL="https://api.himodels.ai/v1",
                            IMAGE_API_KEY="image-fixture", IMAGE_API_PROXY_URL="unix:///service/image.sock",
                            RETRY_MAX_ATTEMPTS=2), patch.object(art_image.asyncio, "sleep"), \
             patch.object(httpcore.AnyIOBackend, "connect_unix_socket", return_value=stream) as unix, \
             patch.object(httpcore.AnyIOBackend, "connect_tcp", side_effect=AssertionError("不应尝试直连")), \
             self.assertLogs(art_image.logger, "WARNING"):
            args = dict(prompt="原创图标", size="1024x1024", quality="medium")
            with self.assertRaises(art_image.ArtImageAPIError):
                await art_image.generate(**args)
            with self.assertRaises(art_image.ArtImageAPIError):
                await art_image.edit(**args, references=[art_image.ReferenceImage("ref.png", b"reference")])
        self.assertEqual([call.args[0] for call in unix.await_args_list], ["/service/image.sock"] * 4)
        self.assertEqual(stream.start_tls.await_count, 4)
        for call in stream.start_tls.await_args_list:
            self.assertEqual(call.kwargs["server_hostname"], "api.himodels.ai")
            self.assertTrue(call.kwargs["ssl_context"].check_hostname)
            self.assertEqual(call.kwargs["ssl_context"].verify_mode, ssl.CERT_REQUIRED)

    async def test_http_proxy_is_scoped_to_himodels_images_and_errors_hide_credentials(self):
        """相同域名的文本请求、其他图片网关以及未配置专用代理的请求都维持原路线。"""
        root = "https://api.himodels.ai/v1"
        proxy = "http://user:private-fixture@127.0.0.1:7890"
        args = dict(prompt="原创图标", size="1024x1024", quality="medium")
        with patch.multiple(art_image, IMAGE_PROVIDER="openai", IMAGE_API_BASE_URL=root, RETRY_MAX_ATTEMPTS=1,
                            IMAGE_API_KEY="image-fixture", IMAGE_API_PROXY_URL=proxy), \
             patch.object(httpcore.AnyIOBackend, "connect_tcp", side_effect=httpcore.ConnectError(proxy)) as dial, \
             self.assertLogs(art_image.logger, "WARNING") as logs:
            with self.assertRaises(art_image.ArtImageAPIError) as error:
                await art_image.generate(**args)
            self.assertNotIn("private-fixture", str(error.exception) + str(logs.output))
            async with httpx.AsyncClient() as text_client:
                with self.assertRaises(httpx.ConnectError):
                    await text_client.get(root + "/models")
            with patch.object(art_image, "IMAGE_API_BASE_URL", "https://other.invalid/v1"), \
                 self.assertRaises(art_image.ArtImageAPIError):
                await art_image.generate(**args)
            with patch.object(art_image, "IMAGE_API_PROXY_URL", ""), self.assertRaises(art_image.ArtImageAPIError):
                await art_image.generate(**args)
        self.assertEqual([call.args[:2] for call in dial.await_args_list], [
            ("127.0.0.1", 7890), ("api.himodels.ai", 443), ("other.invalid", 443), ("api.himodels.ai", 443)])

    async def test_invalid_proxy_stops_before_dialing(self):
        with patch.multiple(art_image, IMAGE_PROVIDER="openai", IMAGE_API_BASE_URL="https://api.himodels.ai/v1",
                            IMAGE_API_KEY="image-fixture"), patch.object(httpx, "AsyncClient") as client:
            for url in ("unix:relative.sock", "unix://not-local/image.sock", "http://user:private-fixture@local:bad"):
                with self.subTest(url=url), patch.object(art_image, "IMAGE_API_PROXY_URL", url), \
                     self.assertRaises(art_image.ArtImageConfigError) as error:
                    await art_image.generate(prompt="原创图标", size="1024x1024", quality="medium")
                self.assertNotIn("private-fixture", str(error.exception))
        client.assert_not_called()

    def response(self):
        return httpx.Response(200, json={"data": [{"b64_json": base64.b64encode(b"image-fixture").decode()}]})

    async def test_edit_streams_original_images_in_order_across_retries(self):
        """使用真实 multipart 编码，模拟首次上传中途超时，核对第二次从原始字节开头发送。"""
        first = b"a" * 1_337_995
        second = b"b" * 51_530
        attempts = []

        class Transport(httpx.AsyncBaseTransport):
            async def handle_async_request(self, request):
                chunks = []
                attempts.append(chunks)
                async for chunk in request.stream:
                    chunks.append(chunk)
                    if len(attempts) == 1 and chunk.startswith(b"aaa"):
                        raise httpx.WriteTimeout("模拟参考图上传超时")
                return httpx.Response(200)

        client = httpx.AsyncClient
        def create_client(**options):
            return client(transport=Transport(), **options)

        files = [("image[]", ("first.png", first, "image/png")), ("image[]", ("second.webp", second, "image/webp"))]
        with patch.object(httpx, "AsyncClient", side_effect=create_client), patch.object(art_image.asyncio, "sleep"):
            response = await art_image._post_with_retry("https://image.invalid/edit", op="edit", timeout=180, files=files)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(attempts), 2)
        self.assertLessEqual(max(map(len, attempts[1])), 64 * 1024)
        body = b"".join(attempts[1])
        self.assertEqual((body.count(first), body.count(second)), (1, 1))
        self.assertLess(body.index(first), body.index(second))

    def test_model_preference_only_changes_the_order_of_enabled_models(self):
        with patch.multiple(art_image, IMAGE_PROVIDER="openai", IMAGE_MODEL="default", IMAGE_AVAILABLE_MODELS=("flare",)):
            self.assertEqual(art_image.model_candidates(preferred="flare"), ["flare", "default"])
            self.assertEqual(art_image.model_candidates(preferred="unknown"), ["default", "flare"])
            self.assertEqual(art_image.model_candidates(requested="default", preferred="flare"), ["default"])

    async def test_openai_generation_and_edit_share_explicit_model_and_bearer(self):
        """两个操作都使用同一个已选网关，参考图必须真实进入multipart。"""
        with patch.multiple(art_image, IMAGE_PROVIDER="openai", IMAGE_API_BASE_URL="https://image.invalid/v1",
                            IMAGE_API_KEY="image-test-credential", IMAGE_MODEL="gpt-image-2",
                            IMAGE_AVAILABLE_MODELS=("gpt-image-2.5-flare",)), \
             patch.object(art_image, "_post_with_retry", AsyncMock(return_value=self.response())) as post:
            result = await art_image.generate(prompt="原创商路背景", size="1536x1024", quality="high")
            self.assertEqual(result, b"image-fixture")
            args, kwargs = post.call_args
            self.assertEqual(args, ("https://image.invalid/v1/images/generations",))
            self.assertEqual(kwargs["headers"]["Authorization"], "Bearer image-test-credential")
            self.assertEqual(kwargs["json"]["model"], "gpt-image-2")
            reference = art_image.ReferenceImage("reference.png", b"reference-fixture", "image/png")
            await art_image.edit(prompt="保留构图", size="1024x1024", quality="medium", references=[reference],
                                 model="gpt-image-2.5-flare")
            args, kwargs = post.call_args
            self.assertEqual(args, ("https://image.invalid/v1/images/edits",))
            self.assertEqual(kwargs["data"]["model"], "gpt-image-2.5-flare")
            self.assertEqual(kwargs["files"], [("image[]", ("reference.png", b"reference-fixture", "image/png"))])

    async def test_azure_contract_is_preserved(self):
        with patch.multiple(art_image, IMAGE_PROVIDER="azure", AZURE_IMAGE_ENDPOINT="https://azure.invalid",
                            AZURE_IMAGE_API_KEY="azure-test-credential", AZURE_IMAGE_DEPLOYMENT="art-deployment",
                            AZURE_IMAGE_API_VERSION="test-version"), \
             patch.object(art_image, "_post_with_retry", AsyncMock(return_value=self.response())) as post:
            await art_image.generate(prompt="原创背景", size="1024x1024", quality="medium")
            args, kwargs = post.call_args
            self.assertEqual(args[0], "https://azure.invalid/openai/deployments/art-deployment/images/generations?api-version=test-version")
            self.assertEqual(kwargs["headers"]["api-key"], "azure-test-credential")
            self.assertNotIn("model", kwargs["json"])
            with self.assertRaisesRegex(ValueError, "可选型号"):
                await art_image.generate(prompt="原创背景", size="1024x1024", quality="medium", model="gpt-image-2.5-flare")
            self.assertEqual(post.await_count, 1)

    def test_upstream_credentials_are_removed_before_truncation_and_error_display(self):
        key = "private-fixture-" * 20
        response = httpx.Response(401, json={"error": {"message": f"认证失败：{key}"}})
        with patch.object(art_image, "IMAGE_API_KEY", key):
            self.assertNotIn("private-fixture", art_image._short_error_text(response))
            with self.assertRaises(art_image.ArtImageAPIError) as raised:
                art_image._parse_image_response(response)
            self.assertNotIn(key, str(raised.exception))
            self.assertIn("[凭据已隐藏]", str(raised.exception))
