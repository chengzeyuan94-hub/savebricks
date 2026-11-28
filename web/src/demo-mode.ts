/** The recognition client and the page chrome must agree, including for an empty mock flag. */
export function mockMode(): string | null {
  return new URLSearchParams(globalThis.location?.search).get("mock");
}

export function isMock(): boolean {
  return mockMode() !== null;
}

export const demoPhotoNotice = "这是演示数据，不是你照片里的零件";

export function switchToRealRecognition() {
  const url = new URL(location.href);
  url.searchParams.delete("mock");
  location.replace(url.href);
}
