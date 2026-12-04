import type { NextConfig } from 'next';

// next build 和生产启动脚本均设置生产环境。
const isProd =
  process.env.CODER_PROJECT_ENV === 'PROD' ||
  process.env.NODE_ENV === 'production';

const nextConfig: NextConfig = {
  allowedDevOrigins: ['*.cxiagents.com'],
  // Coze ships its own chunk loader; let Node load the server SDK directly.
  serverExternalPackages: ['coze-coding-dev-sdk'],

  // 部署容器小内存下类型检查进程会 OOM（编译本身成功）；类型检查由提交门禁 ts-check 承担，构建只做编译
  typescript: {
    ignoreBuildErrors: true,
  },

  async redirects() {
    return [5000, 5003].map(port => ({
      source: '/:path*',
      has: [{ type: 'header' as const, key: 'host', value: `0\\.0\\.0\\.0:${port}` }],
      destination: `http://localhost:${port}/:path*`,
      permanent: false,
    }));
  },

  // 生产关闭浏览器端 sourcemap，减少构建与运行时内存占用
  productionBrowserSourceMaps: false,

  // Next.js 16 构建默认使用 Turbopack，不再保留自定义 webpack 配置（存在时构建会直接中止）
  experimental: {
    // One 100 MiB score file plus the surrounding multipart form fields.
    proxyClientMaxBodySize: 101 * 1024 * 1024,
    // 构建 worker 数对齐容器 CPU 配额（build.sh 注入 NEXT_BUILD_CPUS）。
    cpus: process.env.NEXT_BUILD_CPUS
      ? Number(process.env.NEXT_BUILD_CPUS)
      : undefined,
    // 大体积库按需导入，降低打包体积与运行时内存
    optimizePackageImports: [
      'lucide-react',
      'date-fns',
      'recharts',
      '@supabase/supabase-js',
      'react-day-picker',
      '@aws-sdk/client-s3',
      '@aws-sdk/lib-storage',
      'embla-carousel-react',
      'drizzle-orm',
      'vaul',
      'cmdk',
      'input-otp',
      'fast-xml-parser',
    ],
    // 生产关预加载省常驻内存；dev 由框架自身禁用（源码 !options.dev 守卫），此值在 dev 无实际效果
    preloadEntriesOnStart: !isProd,
  },

  images: {
    // dev 关图片优化：首屏 GIF 优化零收益却要加载 sharp 并刷警告；生产保留优化
    unoptimized: !isProd,
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '*',
        pathname: '/**',
      },
    ],
  },
};

export default nextConfig;
