export function activeLanguage() {
  return isChinese(globalThis.document?.documentElement?.lang ?? "en") ? "zh-CN" : "en";
}

export function editionLanguage() {
  return isChinese(globalThis.document?.documentElement?.dataset?.edition ?? "en") ? "zh-CN" : "en";
}

export function isChinese(language = activeLanguage()) {
  return /^zh(?:-|$)/i.test(language);
}

export function t(english, chinese, language = activeLanguage()) {
  return isChinese(language) ? chinese : english;
}
