/**
 * Probe WebGL / GPU and pick a render tier.
 * Rain/snow/bloom assume a working GPU path; we degrade when it is weak or missing.
 */

export class GraphicsUnavailableError extends Error {
  constructor(message = '当前环境无法启用 WebGL 图形加速') {
    super(message)
    this.name = 'GraphicsUnavailableError'
  }
}

const TIER_SETTINGS = {
  high: {
    tier: 'high',
    pixelRatioCap: 1.25,
    antialias: true,
    powerPreference: 'high-performance',
    shadows: true,
    shadowMapSize: 1024,
    bloom: true,
    rainCount: 1100,
    snowCount: 1600,
    mistCount: 220,
    dustCount: 280,
    bugCount: 160,
    leafBudget: 1,
  },
  medium: {
    tier: 'medium',
    pixelRatioCap: 1,
    antialias: false,
    powerPreference: 'default',
    shadows: true,
    shadowMapSize: 256,
    bloom: true,
    rainCount: 520,
    snowCount: 720,
    mistCount: 120,
    dustCount: 140,
    bugCount: 80,
    leafBudget: 0.7,
  },
  low: {
    tier: 'low',
    pixelRatioCap: 0.85,
    antialias: false,
    powerPreference: 'low-power',
    shadows: false,
    shadowMapSize: 128,
    bloom: false,
    rainCount: 160,
    snowCount: 220,
    mistCount: 60,
    dustCount: 50,
    bugCount: 36,
    leafBudget: 0.4,
  },
}

function readGpuName(gl) {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    if (!ext) return ''
    return String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '')
  } catch {
    return ''
  }
}

function isSoftwareGpu(name) {
  return /swiftshader|llvmpipe|softpipe|microsoft basic render|software rasterizer|angle \(microsoft|mesa offscreen/i.test(
    name || '',
  )
}

function tryContext(canvas, type, attrs) {
  try {
    return canvas.getContext(type, attrs)
  } catch {
    return null
  }
}

/**
 * Safe probe on a throwaway canvas (never the live stage canvas).
 * @returns {{ tier: 'none'|'low'|'medium'|'high', settings: object, gpu: string, webgl2: boolean, software: boolean, caveat: boolean, reason?: string }}
 */
export function detectGraphics() {
  if (typeof document === 'undefined') {
    return {
      tier: 'none',
      settings: null,
      gpu: '',
      webgl2: false,
      software: false,
      caveat: true,
      reason: 'no-document',
    }
  }

  const probe = document.createElement('canvas')
  probe.width = 4
  probe.height = 4

  // Prefer a non-caveat context; fall back if the driver only offers software.
  let gl =
    tryContext(probe, 'webgl2', { failIfMajorPerformanceCaveat: true }) ||
    tryContext(probe, 'webgl', { failIfMajorPerformanceCaveat: true }) ||
    tryContext(probe, 'experimental-webgl', { failIfMajorPerformanceCaveat: true })
  let caveat = !gl
  if (!gl) {
    gl =
      tryContext(probe, 'webgl2', { failIfMajorPerformanceCaveat: false }) ||
      tryContext(probe, 'webgl', { failIfMajorPerformanceCaveat: false }) ||
      tryContext(probe, 'experimental-webgl', { failIfMajorPerformanceCaveat: false })
  }

  if (!gl) {
    return {
      tier: 'none',
      settings: null,
      gpu: '',
      webgl2: false,
      software: false,
      caveat: true,
      reason: 'webgl-unavailable',
    }
  }

  const webgl2 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext
  const gpu = readGpuName(gl)
  const software = isSoftwareGpu(gpu)
  const maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE) || 0
  const mobile =
    (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches) ||
    /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '')
  const cores = navigator.hardwareConcurrency || 4
  const mem = navigator.deviceMemory || 8

  let tier = 'high'
  if (software || caveat || maxTex < 2048) tier = 'low'
  else if (mobile || mem <= 4 || cores <= 4 || maxTex < 4096) tier = 'medium'

  // Release the probe context so we do not keep a spare GL forever.
  try {
    gl.getExtension('WEBGL_lose_context')?.loseContext()
  } catch {
    /* ignore */
  }

  return {
    tier,
    settings: { ...TIER_SETTINGS[tier] },
    gpu,
    webgl2,
    software,
    caveat,
  }
}

export function describeGraphics(info) {
  if (!info || info.tier === 'none') {
    return '当前浏览器或设备无法使用 WebGL 图形加速，无法渲染 3D 场景。请尝试更新显卡驱动、换用 Chrome / Edge，或关闭强制软件渲染。'
  }
  if (info.tier === 'low') {
    return info.software
      ? '检测到软件渲染，已自动降级特效以保证可运行。'
      : '图形性能有限，已自动降低阴影与粒子密度。'
  }
  if (info.tier === 'medium') {
    return '已按中等画质运行（降低抗锯齿与粒子数量）。'
  }
  return ''
}
