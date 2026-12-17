import { defineConfig } from 'wxt';

// Domain backend mặc định được cấp sẵn quyền. Domain khác sẽ được xin quyền
// (optional_host_permissions) khi lưu cấu hình ở trang tùy chọn.
const BACKEND_HOSTS = (process.env.WXT_BACKEND_HOSTS ?? 'https://*.vercel.app/*,http://localhost/*')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

export default defineConfig({
  srcDir: '.',
  imports: false,
  manifest: {
    name: 'YT Phụ đề Việt',
    description: 'Dịch phụ đề YouTube tiếng Anh sang tiếng Việt bằng ChatGPT web, xem lại trên Chrome và điện thoại.',
    permissions: ['storage', 'tabs', 'alarms'],
    host_permissions: ['https://www.youtube.com/*', 'https://chatgpt.com/*', ...BACKEND_HOSTS],
    optional_host_permissions: ['https://*/*', 'http://*/*'],
  },
});
