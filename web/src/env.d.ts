/// <reference types="vite/client" />

declare module '*.vue' {
  import type { DefineComponent } from 'vue'
  const component: DefineComponent<{}, {}, any>
  export default component
}

interface ImportMetaEnv {
  readonly VITE_API_BASE: string
  readonly VITE_DATA_SERVICE_URL: string
  readonly VITE_AI_API_URL: string
  /**
   * OTLP/HTTP 目标（base URL 或完整 URL）。空 = 只传播 traceparent、不上报。
   * 浏览器直发 collector 需要部署面对该 origin 放开 CORS（k8s-gitops）。
   */
  readonly VITE_OTEL_EXPORTER_OTLP_ENDPOINT: string
  /** 采样比例（0–1），缺省 0.15；只影响是否上报，不影响 traceparent 传播。 */
  readonly VITE_OTEL_TRACES_SAMPLER_ARG: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
