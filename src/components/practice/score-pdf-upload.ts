// 线上部署网关对单次请求体的硬限制（实测 16MiB，multipart 仍需少量余量）。
export const DEPLOYMENT_UPLOAD_LIMIT = 16 * 1024 * 1024 - 2 * 1024
export const UPLOAD_LIMIT_LABEL = '16MB'