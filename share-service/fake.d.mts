export function localService(): {
  kept: Map<string, { fields: Map<string, string>; until: number }>;
  later(days: number): void;
  fetch(url: string, init?: RequestInit): Promise<Response>;
};
