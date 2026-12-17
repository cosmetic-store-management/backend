export type PosShiftStatus = "open" | "closed" | "reconciled";

const transitions: Record<PosShiftStatus, readonly PosShiftStatus[]> = {
  open: ["closed"],
  closed: ["reconciled"],
  reconciled: [],
};

export function assertPosShiftTransition(from: PosShiftStatus, to: PosShiftStatus): void {
  if (!transitions[from].includes(to)) {
    throw new Error(`Invalid POS shift transition: ${from} -> ${to}`);
  }
}

