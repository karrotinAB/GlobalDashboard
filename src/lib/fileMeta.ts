// 저장소에 올리는 파일: 내려받을 때 원래 이름으로 저장되게 (저장소 주소에는 시각-이름_바뀜 이 붙어서)
//   inline = 누르면 지금처럼 열리고, 저장하면 원래 이름
export function nameMeta(name: string, contentType?: string) {
  return { contentDisposition: `inline; filename*=UTF-8''${encodeURIComponent(name)}`, ...(contentType ? { contentType } : {}) };
}
