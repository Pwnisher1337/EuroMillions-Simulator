export interface Ticket {
  main: number[];
  stars: number[];
  lo: number;
  hi: number;
  starMask: number;
  isCustom: boolean;
}

export interface RandomTicketMask {
  lo: number;
  hi: number;
  starMask: number;
}

export interface BatchResult {
  drawsDone: number;
  hitTicket: number;
  emHits: Uint32Array;
  scHits: Uint32Array;
  mainLo: number;
  mainHi: number;
  starMask: number;
  scLo: number;
  scHi: number;
  randomTickets?: RandomTicketMask[];
}

export interface SimKernel {
  readonly backend: 'wasm' | 'js-swar';
  setSeed(seed4: Uint32Array): void;
  setTickets(tickets: Ticket[]): void;
  runBatch(maxDraws: number, stopOnJackpot: boolean): BatchResult;
  runBatchRandom(maxDraws: number, ticketCount: number, stopOnJackpot: boolean): BatchResult;
}
