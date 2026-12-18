const KEY = "eva:signed-in-hint";

export function readSignedInHint(): boolean {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

export function writeSignedInHint(signedIn: boolean): void {
  try {
    localStorage.setItem(KEY, signedIn ? "1" : "0");
  } catch {
  }
}
