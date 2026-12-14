export function deliveryAvailability(order, carry, piece) {
  const current = !!piece && carry?.currentPiece === piece;
  const blocked = current && (carry.animating || ["toPickup", "firing", "toKiln"].includes(carry.carryState));
  const allowed = !!order && !!piece && !blocked;
  return { allowed, takeFromTray: !!(allowed && current && carry.carryState === "toShelf") };
}

export function canShowLetter({ waitingOrder, activeOrder, canCraft, shown }) {
  return !!(canCraft && !activeOrder && waitingOrder && !shown.has(String(waitingOrder.id)));
}
