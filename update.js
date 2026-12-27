// POST /api/update { id, name?, image?: { base64 } } — 등록된 펫/아이템의 이름·이미지 수정 (관리자만)
import { allSubmissions, configured, fail, isAdmin, onlyPost, saveImage, saveSubmission, send, takenNames } from './_lib.js'
import { cleanItem, cleanPet, itemErrors, MAX_IMAGE_BYTES, petErrors } from '../src/lib/validate.js'

export default async function handler(req, res) {
  if (!onlyPost(req, res)) return
  if (!isAdmin(req)) return fail(res, 401, '로그인이 필요합니다.')
  if (!configured()) return fail(res, 503, '저장소가 아직 연결되지 않았습니다.')
  const { id, name, family, image } = req.body ?? {}
  try {
    const subs = await allSubmissions()
    const sub = subs.find((s) => s.id === id)
    if (!sub) return fail(res, 404, '수정할 항목을 찾지 못했습니다.')

    // 이름 중복 검사: 자기 자신은 빼고, 기본 데이터 + 다른 승인 항목과 비교
    const others = subs.filter((s) => s.id !== id && s.status === 'approved' && s.kind === sub.kind).map((s) => s.entry.name)
    const taken = [...takenNames(sub.kind), ...others]

    // 새 이미지가 오면 교체, 아니면 기존 유지
    let picture = sub.entry.image
    if (image?.base64) {
      const saved = await saveImage(image.base64, MAX_IMAGE_BYTES)
      if (saved.error) return fail(res, 400, saved.error)
      picture = saved.url
    }

    const nextName = typeof name === 'string' && name.trim() ? name.trim() : sub.entry.name
    const merged = { ...sub.entry, name: nextName, image: picture }
    // 계열: 보내면 교체(빈 값이면 제거), 안 보내면 기존 유지
    if (typeof family === 'string') {
      if (family.trim()) merged.family = family.trim()
      else delete merged.family
    }
    const errors = sub.kind === 'pet' ? petErrors(merged, taken) : itemErrors(merged, taken)
    if (errors.length) return fail(res, 400, ...errors)

    const clean = sub.kind === 'pet' ? cleanPet(merged) : cleanItem(merged)
    await saveSubmission({ ...sub, entry: clean, reviewedAt: Date.now() })
    send(res, 200, { ok: true, errors: [] })
  } catch {
    fail(res, 500, '수정하지 못했습니다. 잠시 뒤 다시 시도하세요.')
  }
}
