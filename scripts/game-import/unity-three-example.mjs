// 将素材包解压到可静态访问的目录，在已安装 three 的工程中传入该目录的 URL。
import { TextureLoader } from 'three';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';

export async function loadUnityExamples(directory) {
  const base = new URL('./', directory);
  const response = await fetch(new URL('manifest.json', base));
  if (!response.ok) throw new Error('无法读取 Unity 素材清单');
  const manifest = await response.json();
  const asset = type => manifest.assets.find(item => item.type === type && item.status === 'exported');
  const mesh = asset('Mesh');
  const texture = asset('Texture2D') || asset('Sprite');
  // 两个样本分别验证几何与纹理读取。材质、骨骼和动画的绑定依据原生描述另行适配。
  return {
    mesh: mesh ? await new OBJLoader().loadAsync(new URL(mesh.path, base).href) : null,
    texture: texture ? await new TextureLoader().loadAsync(new URL(texture.path, base).href) : null,
    manifest,
  };
}
