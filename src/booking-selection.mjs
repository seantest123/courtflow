// Keep a mutable draft separate from submitted reservations.
export function selectionLocked({panelOpen,step,processing,reservationUncertain,balanceUncertain,checkoutManualPaymentId,holdDeadline}){return !!processing||!!(panelOpen&&(step!=="details"||reservationUncertain||balanceUncertain||checkoutManualPaymentId||holdDeadline));}
export function toggleDraftSlot(selected,slot){if(selected.some(s=>s.id===slot.id))return selected.filter(s=>s.id!==slot.id);if(selected.length>=3)return selected;return [...selected,slot];}
