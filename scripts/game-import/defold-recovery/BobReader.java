import com.dynamo.bob.archive.ManifestBuilder.CryptographicOperations;
import com.dynamo.bob.archive.ResourceEncryption;
import com.dynamo.gamesys.proto.Gui.SceneDesc;
import com.dynamo.liveupdate.proto.Manifest;
import com.dynamo.lua.proto.Lua.LuaModule;
import com.dynamo.particle.proto.Particle.ParticleFX;
import com.google.protobuf.Message;
import com.google.protobuf.TextFormat;
import net.jpountz.lz4.LZ4Factory;

import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.util.Arrays;

/** 仅在隔离进程中使用固定版本 Bob。路径只取本地序号，不使用任何包内路径。 */
class BobReader {
    public static void main(String[] args) throws Exception {
        var file = Manifest.ManifestFile.parseFrom(Files.readAllBytes(Path.of("game.dmanifest")));
        var manifest = Manifest.ManifestData.parseFrom(file.getData());
        var head = manifest.getHeader();
        var key = CryptographicOperations.loadPublicKey("game.public.der", head.getSignatureSignAlgorithm());
        var digest = CryptographicOperations.hash(file.getData().toByteArray(), head.getSignatureHashAlgorithm());
        var signed = CryptographicOperations.decrypt(file.getSignature().toByteArray(), head.getSignatureSignAlgorithm(), key);
        if (!MessageDigest.isEqual(digest, signed)) {
            throw new IllegalArgumentException("归档清单与包内公钥签名不一致");
        }
        var decoder = LZ4Factory.safeInstance().safeDecompressor();
        for (int i = 0; i < manifest.getResourcesCount(); i++) {
            var path = Path.of(i + ".raw");
            if (!Files.exists(path)) continue;
            var entry = manifest.getResources(i);
            byte[] data = Files.readAllBytes(path);
            var hash = CryptographicOperations.hash(data, head.getResourceHashAlgorithm());
            if (!MessageDigest.isEqual(hash, entry.getHash().getData().toByteArray())) {
                throw new IllegalArgumentException("模块与已签名的原包清单不匹配");
            }
            if (entry.getSize() < 0 || entry.getSize() > 8_000_000) {
                throw new IllegalArgumentException("模块大小超限");
            }
            // 只适配 Bob 标准资源格式。自定义插件、专用密钥和 Lua 字节码不做恢复。
            if ((entry.getFlags() & 4) != 0) {
                byte[] transformed = ResourceEncryption.encrypt(data);
                if (!Arrays.equals(ResourceEncryption.encrypt(transformed), data)) {
                    throw new IllegalArgumentException("不支持的资源存储方式");
                }
                data = transformed;
            }
            if ((entry.getFlags() & 8) != 0) {
                data = decoder.decompress(data, entry.getSize());
            }
            if (data.length != entry.getSize()) {
                throw new IllegalArgumentException("模块长度与清单不符");
            }
            Files.write(Path.of("/out", i + ".bin"), data);
            // 只按已签名路径选择固定消息类型。写出前反向解析，不能静默忽略新版字段。
            var url = entry.getUrl();
            if (url.endsWith(".guic") || url.endsWith(".particlefxc")) {
                Message config = url.endsWith(".guic") ? SceneDesc.parseFrom(data) : ParticleFX.parseFrom(data);
                String text = TextFormat.printToUnicodeString(config);
                var restored = config.newBuilderForType();
                TextFormat.merge(text, restored);
                if (!restored.build().equals(config)) {
                    throw new IllegalArgumentException("界面或粒子配置转为文本后校验失败");
                }
                Files.writeString(Path.of("/out", i + ".config"), text);
                continue;
            }
            var module = LuaModule.parseFrom(data);
            var src = module.getSource();
            if (!src.getScript().isEmpty() && src.getScript().isValidUtf8()) {
                Files.write(Path.of("/out", i + ".txt"), src.getScript().toByteArray());
                Files.writeString(Path.of("/out", i + ".name"), src.getFilename());
            }
        }
    }
}
