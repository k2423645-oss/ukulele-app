import { expect, type Locator, type Page } from '@playwright/test'

// 한글 조합 입력 흉내 (Chromium CDP Input.imeSetComposition → insertText).
// 실제 IME 처럼 compositionstart → 조합 중 input(isComposing) 여러 번 → compositionend 가 일어나고,
// 조합 중 글자마다 React onChange → 다시 렌더된다. 그때 입력칸 포커스가 풀리면 다음 조합이 엉뚱한 곳으로 가서
// 값이 "악뮤"가 되지 않는다 (예전 버그: "ㅇ ㅏ ㄱ"처럼 끊김).

const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'

/** 한 음절을 IME 조합 단계로: 악 → ['ㅇ', '아', '악'], 뮤 → ['ㅁ', '뮤'] */
export function compositionSteps(syllable: string): string[] {
  const code = syllable.charCodeAt(0) - 0xac00
  if (code < 0 || code > 11171) return [syllable]
  const cho = Math.floor(code / 588)
  const jong = code % 28
  const open = String.fromCharCode(0xac00 + code - jong)
  return jong ? [CHO[cho], open, syllable] : [CHO[cho], syllable]
}

/** 입력칸을 눌러 포커스를 준 뒤 한글을 음절마다 조합해서 넣는다. 끝나면 값·포커스·조합 이벤트를 확인. */
export async function typeHangul(page: Page, input: Locator, text: string) {
  await input.click()
  await input.evaluate((el) => {
    const w = window as unknown as { __ime: { start: number; end: number } }
    w.__ime = { start: 0, end: 0 }
    el.addEventListener('compositionstart', () => w.__ime.start++)
    el.addEventListener('compositionend', () => w.__ime.end++)
  })
  const cdp = await page.context().newCDPSession(page)
  for (const ch of text) {
    for (const step of compositionSteps(ch)) {
      await cdp.send('Input.imeSetComposition', { text: step, selectionStart: step.length, selectionEnd: step.length })
      // 조합 중 렌더가 끝날 시간을 준다 (버그가 있으면 이 사이에 포커스가 빠짐)
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
    }
    await cdp.send('Input.insertText', { text: ch })
  }
  await cdp.detach()
  await expect(input).toHaveValue(new RegExp(`${text}$`))
  await expect(input).toBeFocused()
  const ime = await page.evaluate(() => (window as unknown as { __ime: { start: number; end: number } }).__ime)
  expect(ime.start).toBeGreaterThanOrEqual([...text].length)
  expect(ime.end).toBe(ime.start)
}
