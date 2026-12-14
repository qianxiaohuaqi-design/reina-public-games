import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');

const args = process.argv.slice(2);
const uniBin = path.resolve(
  projectRoot,
  'node_modules',
  '@dcloudio',
  'vite-plugin-uni',
  'bin',
  'uni.js'
);

const child = spawn(process.execPath, [uniBin, ...args], {
  cwd: projectRoot,
  stdio: 'inherit',
  env: {
    ...process.env,
    // 关键：指向 draw-guess 根目录，100% 兼容原有 HBuilderX 工程目录结构
    UNI_INPUT_DIR: projectRoot
  }
});

child.on('exit', (code) => {
  process.exit(code ?? 0);
});
