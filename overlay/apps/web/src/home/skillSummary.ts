const TRIGGER_WORDING =
  /(?<=[.!?)])\s+(?:use (?:this|when|whenever|it|for|only|proactively)|also (?:use|triggers?)|triggers?) /i;

export function summarizeSkill(description: string): string {
  return description.split(TRIGGER_WORDING)[0]!.trim();
}
