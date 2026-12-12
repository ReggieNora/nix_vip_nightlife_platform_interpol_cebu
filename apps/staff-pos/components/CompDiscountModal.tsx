'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  formatPhpCurrency,
  isSpiritBottleCategory,
  VIP_DRINK_CATALOG,
  VIP_PREORDER_BOTTLES,
  type DrinkTicket,
} from '@nix/database';
import {
  COMP_REASON_PRESETS,
  TABLE_DISCOUNT_PERCENT_PRESETS,
  normalizeShortStaffName,
  type CompDiscountRequest,
} from './compRequests';

export interface CompTargetTable {
  code: string;
  name: string;
  guestName: string;
  minSpendPhp: number;
  baseSpendPhp: number;
  grossSpendPhp: number;
  approvedCompPhp: number;
  currentSpendPhp: number;
}

interface CompDiscountModalProps {
  open: boolean;
  initialTableCode: string | null;
  tables: CompTargetTable[];
  tickets: DrinkTicket[];
  isOwnerMode: boolean;
  staffName: string;
  allowTablePicker?: boolean;
  onClose: () => void;
  onSubmit: (request: CompDiscountRequest) => void;
}

type TargetMode = 'item' | 'discount';
type DiscountSubMode = 'percent' | 'amount';

interface CompableItemOption {
  key: string;
  skuId: string;
  name: string;
  unitPricePhp: number;
  qtyOnTab: number;
  sourceLabel: string;
}

const CATALOG_BY_ID = new Map(VIP_DRINK_CATALOG.map((item) => [item.sku_id, item]));

export function CompDiscountModal({
  open,
  initialTableCode,
  tables,
  tickets,
  isOwnerMode,
  staffName,
  allowTablePicker = false,
  onClose,
  onSubmit,
}: CompDiscountModalProps) {
  const customAmountInputId = useId();
  const noteInputId = useId();

  const [selectedTableCode, setSelectedTableCode] = useState<string>(
    initialTableCode || tables[0]?.code || 'V4'
  );
  const [targetMode, setTargetMode] = useState<TargetMode>('item');
  const [selectedItemKey, setSelectedItemKey] = useState<string>('');
  const [discountSubMode, setDiscountSubMode] = useState<DiscountSubMode>('percent');
  const [selectedPercent, setSelectedPercent] = useState<number>(15);
  const [customAmountText, setCustomAmountText] = useState<string>('');
  const [selectedReason, setSelectedReason] = useState<string>(COMP_REASON_PRESETS[0]);
  const [note, setNote] = useState<string>('');

  const wasOpenRef = useRef(false);
  const latestTablesRef = useRef(tables);
  const latestInitialTableCodeRef = useRef(initialTableCode);
  const onCloseRef = useRef(onClose);

  latestTablesRef.current = tables;
  latestInitialTableCodeRef.current = initialTableCode;
  onCloseRef.current = onClose;

  // Initialize form state ONLY ONCE when `open` transitions from false -> true.
  // Never depend on live polling/realtime `tables` or `tickets` references while open.
  useEffect(() => {
    const justOpened = open && !wasOpenRef.current;
    wasOpenRef.current = open;
    if (!justOpened) return;

    const currentTables = latestTablesRef.current;
    const requestedCode = latestInitialTableCodeRef.current;
    const preferred =
      (requestedCode && currentTables.some((t) => t.code === requestedCode)
        ? requestedCode
        : currentTables.find((t) => t.currentSpendPhp > 0)?.code || currentTables[0]?.code) || 'V4';

    setSelectedTableCode(preferred);
    setTargetMode('item');
    setDiscountSubMode('percent');
    setSelectedPercent(15);
    setCustomAmountText('');
    setSelectedReason(COMP_REASON_PRESETS[0]);
    setNote('');
  }, [open]);

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open]);

  const activeTable = useMemo(() => {
    return tables.find((t) => t.code === selectedTableCode) || tables[0] || null;
  }, [tables, selectedTableCode]);

  // Build compable item list for the active booth (actual ticket items first, plus opening bottle service fallback)
  const compableItems = useMemo<CompableItemOption[]>(() => {
    if (!activeTable) return [];
    const bySku = new Map<string, CompableItemOption>();

    const boothTickets = tickets.filter((t) => t.table_id === activeTable.code);
    for (const ticket of boothTickets) {
      for (const item of ticket.items) {
        const catalog = CATALOG_BY_ID.get(item.sku_id);
        const displayName = catalog?.shortName || item.name;
        const existing = bySku.get(item.sku_id);
        if (existing) {
          existing.qtyOnTab += item.qty;
        } else {
          bySku.set(item.sku_id, {
            key: `ticket-${item.sku_id}`,
            skuId: item.sku_id,
            name: displayName,
            unitPricePhp: item.unit_price_php,
            qtyOnTab: item.qty,
            sourceLabel: 'On Tab',
          });
        }
      }
    }

    // If the booth has opening bottle service balance (baseSpendPhp) with no itemized ticket yet,
    // offer realistic bottle items from the VIP catalog so staff/owner can always comp a specific bottle
    if (bySku.size === 0) {
      const referenceCap = Math.max(activeTable.currentSpendPhp, activeTable.minSpendPhp, 6500);
      const flagshipBottles = VIP_PREORDER_BOTTLES.filter(
        (c) => c.unit_price_php <= referenceCap
      ).slice(0, 4);

      const fallbackPool =
        flagshipBottles.length > 0
          ? flagshipBottles
          : VIP_DRINK_CATALOG.filter((c) => isSpiritBottleCategory(c.category)).slice(0, 4);

      for (const bottle of fallbackPool) {
        bySku.set(bottle.sku_id, {
          key: `opening-${bottle.sku_id}`,
          skuId: bottle.sku_id,
          name: bottle.shortName,
          unitPricePhp: bottle.unit_price_php,
          qtyOnTab: 1,
          sourceLabel: activeTable.baseSpendPhp > 0 ? 'Bottle Service' : 'VIP Menu',
        });
      }
    }

    return Array.from(bySku.values()).sort((a, b) => b.unitPricePhp - a.unitPricePhp);
  }, [activeTable, tickets]);

  // Keep selectedItemKey synced with the active booth's items
  useEffect(() => {
    if (compableItems.length === 0) {
      setSelectedItemKey('');
      return;
    }
    setSelectedItemKey((prev) =>
      compableItems.some((item) => item.key === prev) ? prev : compableItems[0].key
    );
  }, [compableItems]);

  const selectedItem =
    compableItems.find((item) => item.key === selectedItemKey) || compableItems[0] || null;

  const currentTabBase = activeTable
    ? Math.max(activeTable.currentSpendPhp, activeTable.minSpendPhp)
    : 0;
  const discountBasisPhp = activeTable
    ? activeTable.currentSpendPhp > 0
      ? activeTable.currentSpendPhp
      : activeTable.minSpendPhp
    : 0;

  const customAmountPhp = Number(customAmountText.replace(/[^\d]/g, '')) || 0;

  const computedDiscountPhp = useMemo(() => {
    if (!activeTable) return 0;
    if (targetMode === 'item') {
      return selectedItem ? selectedItem.unitPricePhp : 0;
    }
    if (discountSubMode === 'percent') {
      return Math.round((discountBasisPhp * selectedPercent) / 100);
    }
    return Math.min(Math.max(0, customAmountPhp), Math.max(currentTabBase, 100000));
  }, [
    activeTable,
    targetMode,
    selectedItem,
    discountSubMode,
    discountBasisPhp,
    selectedPercent,
    customAmountPhp,
    currentTabBase,
  ]);

  const projectedBalancePhp = Math.max(0, currentTabBase - computedDiscountPhp);
  const canSubmit = Boolean(activeTable && computedDiscountPhp > 0 && selectedReason);

  const handleConfirm = () => {
    if (!activeTable || !canSubmit) return;

    const nowIso = new Date().toISOString();
    const shortRequester = isOwnerMode ? 'Owner / GM' : normalizeShortStaffName(staffName);

    let kind: CompDiscountRequest['kind'] = 'item_comp';
    let offerSummary = '';

    if (targetMode === 'item' && selectedItem) {
      kind = 'item_comp';
      offerSummary = `Comp: ${selectedItem.name} (${formatPhpCurrency(selectedItem.unitPricePhp)})`;
    } else if (discountSubMode === 'percent') {
      kind = 'percent_discount';
      offerSummary = `${selectedPercent}% Table Discount (-${formatPhpCurrency(computedDiscountPhp)})`;
    } else {
      kind = 'amount_discount';
      offerSummary = `Table Discount (-${formatPhpCurrency(computedDiscountPhp)})`;
    }

    const payload: CompDiscountRequest = {
      id: `comp-${activeTable.code.toLowerCase()}-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
      tableCode: activeTable.code,
      tableName: activeTable.name,
      guestName: activeTable.guestName,
      kind,
      itemSkuId: targetMode === 'item' ? selectedItem?.skuId : undefined,
      itemName: targetMode === 'item' ? selectedItem?.name : undefined,
      itemUnitPricePhp: targetMode === 'item' ? selectedItem?.unitPricePhp : undefined,
      percentOff:
        targetMode === 'discount' && discountSubMode === 'percent' ? selectedPercent : undefined,
      discountAmountPhp: computedDiscountPhp,
      offerSummary,
      reason: selectedReason,
      note: note.trim() || undefined,
      requestedBy: isOwnerMode ? 'Owner / GM' : staffName,
      requestedByShort: shortRequester,
      status: isOwnerMode ? 'approved' : 'pending',
      approvalMode: isOwnerMode ? 'direct_gm' : undefined,
      createdAt: nowIso,
      resolvedAt: isOwnerMode ? nowIso : null,
      resolvedBy: isOwnerMode ? 'Owner / GM' : null,
    };

    onSubmit(payload);
    onClose();
  };

  if (!open || !activeTable) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="comp-discount-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className={`w-full max-w-[390px] max-h-[88dvh] rounded-3xl glass-plum flex flex-col overflow-hidden shadow-[0_24px_70px_rgba(0,0,0,0.9)] ${
          isOwnerMode
            ? 'border border-amber-400/40 shadow-[0_20px_60px_rgba(245,158,11,0.18)]'
            : 'border border-purple-400/35'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className={`shrink-0 px-4 py-3.5 border-b flex items-start justify-between gap-2 ${
            isOwnerMode ? 'border-amber-400/20 bg-amber-950/20' : 'border-purple-500/20'
          }`}
        >
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              {isOwnerMode && (
                <svg
                  className="w-3.5 h-3.5 text-amber-300 shrink-0"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6l7-3z"
                  />
                </svg>
              )}
              <h2
                id="comp-discount-modal-title"
                className={`font-display font-extrabold text-sm tracking-wide ${
                  isOwnerMode ? 'text-amber-100' : 'text-white'
                }`}
              >
                {isOwnerMode ? 'Direct Comp / Discount' : 'Request Comp / Discount'}
              </h2>
            </div>
            <p className="text-[11px] text-purple-300/80 mt-0.5 truncate tabular-nums">
              Booth <strong className="text-white">{activeTable.code}</strong> ({activeTable.guestName}) • Tab{' '}
              <strong className="text-purple-100">{formatPhpCurrency(currentTabBase)}</strong>
            </p>
          </div>

          <button
            type="button"
            aria-label="Close comp and discount modal"
            onClick={onClose}
            className="p-1.5 rounded-full bg-white/5 hover:bg-white/10 text-purple-200 transition-colors"
          >
            <svg
              className="w-4 h-4"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto thin-scroll p-4 space-y-3.5">
          {/* Booth Picker (shown when launched from Owner Dashboard Direct Control) */}
          {allowTablePicker && (
            <div className="space-y-1.5">
              <span className="text-[10px] uppercase tracking-wider font-bold text-amber-200/85 block">
                Select Active Booth
              </span>
              <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                {tables.map((t) => {
                  const active = t.code === activeTable.code;
                  return (
                    <button
                      key={t.code}
                      type="button"
                      onClick={() => setSelectedTableCode(t.code)}
                      className={`shrink-0 px-2.5 py-1.5 rounded-xl border text-left transition-all tabular-nums ${
                        active
                          ? 'bg-amber-500/25 border-amber-300 text-amber-100 shadow-[0_0_12px_rgba(245,158,11,0.2)]'
                          : 'bg-midnight/85 border-purple-500/20 text-purple-200/80 hover:border-purple-400/50'
                      }`}
                    >
                      <span className="block font-display font-extrabold text-[11px] leading-none">
                        {t.code}
                      </span>
                      <span className="block text-[9px] opacity-80 mt-0.5">
                        {formatPhpCurrency(Math.max(t.currentSpendPhp, t.minSpendPhp))}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Target Selection Toggle */}
          <div
            role="tablist"
            aria-label="Comp or discount type"
            className="grid grid-cols-2 gap-1 rounded-2xl bg-midnight/90 border border-purple-500/25 p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={targetMode === 'item'}
              onClick={() => setTargetMode('item')}
              className={`py-2 px-2.5 rounded-xl text-[11px] font-extrabold transition-all ${
                targetMode === 'item'
                  ? isOwnerMode
                    ? 'bg-amber-500/25 border border-amber-400/50 text-amber-100 shadow'
                    : 'bg-purple-600 text-white shadow'
                  : 'text-purple-300/75 hover:text-white'
              }`}
            >
              Comp Specific Item
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={targetMode === 'discount'}
              onClick={() => setTargetMode('discount')}
              className={`py-2 px-2.5 rounded-xl text-[11px] font-extrabold transition-all ${
                targetMode === 'discount'
                  ? isOwnerMode
                    ? 'bg-amber-500/25 border border-amber-400/50 text-amber-100 shadow'
                    : 'bg-purple-600 text-white shadow'
                  : 'text-purple-300/75 hover:text-white'
              }`}
            >
              Table Discount
            </button>
          </div>

          {/* Mode A: Comp Specific Item */}
          {targetMode === 'item' ? (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[10px]">
                <span className="uppercase tracking-wider font-bold text-purple-300/80">
                  Select Item to Comp (₱0)
                </span>
                <span className="text-purple-300/65">Zeroes item price</span>
              </div>
              <div className="space-y-1.5 max-h-[146px] overflow-y-auto thin-scroll pr-0.5">
                {compableItems.map((item) => {
                  const selected = selectedItem?.key === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => setSelectedItemKey(item.key)}
                      className={`w-full rounded-xl px-3 py-2 border text-left flex items-center justify-between gap-2 transition-all tabular-nums ${
                        selected
                          ? isOwnerMode
                            ? 'bg-amber-500/20 border-amber-300/75 text-white shadow-[0_0_12px_rgba(245,158,11,0.16)]'
                            : 'bg-purple-600/30 border-purple-400 text-white shadow-[0_0_12px_rgba(168,85,247,0.2)]'
                          : 'bg-midnight/85 border-purple-500/20 text-purple-200 hover:border-purple-400/45'
                      }`}
                    >
                      <div className="min-w-0">
                        <span className="block text-xs font-bold truncate">
                          {item.name}
                          {item.qtyOnTab > 1 && (
                            <span className="text-[10px] font-semibold text-purple-300/80 ml-1">
                              ({item.qtyOnTab}× on tab)
                            </span>
                          )}
                        </span>
                        <span className="block text-[9px] text-purple-300/65">
                          {item.sourceLabel} • 1 unit comped
                        </span>
                      </div>
                      <span
                        className={`shrink-0 text-xs font-extrabold ${
                          selected
                            ? isOwnerMode
                              ? 'text-amber-200'
                              : 'text-purple-100'
                            : 'text-purple-200/80'
                        }`}
                      >
                        -{formatPhpCurrency(item.unitPricePhp)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            /* Mode B: Table Discount (% Presets or Custom ₱ Off) */
            <div className="space-y-2.5">
              <div className="grid grid-cols-4 gap-1.5 tabular-nums">
                {TABLE_DISCOUNT_PERCENT_PRESETS.map((pct) => {
                  const active = discountSubMode === 'percent' && selectedPercent === pct;
                  return (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => {
                        setDiscountSubMode('percent');
                        setSelectedPercent(pct);
                      }}
                      className={`py-2.5 rounded-xl border text-xs font-extrabold transition-all ${
                        active
                          ? isOwnerMode
                            ? 'bg-amber-500/25 border-amber-300 text-amber-100'
                            : 'bg-purple-600/35 border-purple-400 text-white'
                          : 'bg-midnight/85 border-purple-500/20 text-purple-200 hover:border-purple-400/45'
                      }`}
                    >
                      {pct}%
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setDiscountSubMode('amount')}
                  className={`py-2.5 rounded-xl border text-[11px] font-extrabold transition-all ${
                    discountSubMode === 'amount'
                      ? isOwnerMode
                        ? 'bg-amber-500/25 border-amber-300 text-amber-100'
                        : 'bg-purple-600/35 border-purple-400 text-white'
                      : 'bg-midnight/85 border-purple-500/20 text-purple-200 hover:border-purple-400/45'
                  }`}
                >
                  ₱ Off
                </button>
              </div>

              {discountSubMode === 'amount' && (
                <div>
                  <label
                    htmlFor={customAmountInputId}
                    className="block text-[10px] uppercase tracking-wider font-bold text-purple-300/80 mb-1"
                  >
                    Custom Peso Amount Off
                  </label>
                  <div className="flex rounded-xl bg-midnight border border-purple-500/30 focus-within:border-purple-400 overflow-hidden">
                    <span className="px-3 py-2.5 text-sm font-extrabold text-purple-200 bg-purple-500/10 border-r border-purple-500/20">
                      ₱
                    </span>
                    <input
                      id={customAmountInputId}
                      type="text"
                      inputMode="numeric"
                      value={customAmountText}
                      onChange={(e) => setCustomAmountText(e.target.value.replace(/[^\d]/g, ''))}
                      placeholder="2500"
                      className="w-full px-3 py-2.5 bg-transparent font-display font-extrabold text-sm text-white focus:outline-none tabular-nums"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Reason Presets (One-Tap Chips) */}
          <div className="space-y-1.5">
            <span className="text-[10px] uppercase tracking-wider font-bold text-purple-300/80 block">
              Reason
            </span>
            <div className="flex flex-wrap gap-1.5">
              {COMP_REASON_PRESETS.map((reason) => {
                const active = selectedReason === reason;
                return (
                  <button
                    key={reason}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSelectedReason(reason)}
                    className={`px-2.5 py-1.5 rounded-xl text-[10px] font-bold border transition-all ${
                      active
                        ? isOwnerMode
                          ? 'bg-amber-500/25 border-amber-300 text-amber-100'
                          : 'bg-purple-500/35 border-purple-300 text-white'
                        : 'bg-midnight/85 border-purple-500/20 text-purple-300/80 hover:text-white'
                    }`}
                  >
                    {reason}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Optional Short Note */}
          <div>
            <label
              htmlFor={noteInputId}
              className="block text-[10px] uppercase tracking-wider font-bold text-purple-300/75 mb-1"
            >
              Short Note <span className="normal-case font-normal opacity-75">(Optional)</span>
            </label>
            <input
              id={noteInputId}
              type="text"
              maxLength={80}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g., VIP birthday toast, delayed bottle pour..."
              className="w-full px-3 py-2 rounded-xl bg-midnight/90 border border-purple-500/25 focus:border-purple-400 focus:outline-none text-xs text-white placeholder:text-purple-300/45"
            />
          </div>

          {/* Live Impact Preview */}
          <div
            className={`rounded-2xl px-3.5 py-2.5 border flex items-center justify-between gap-2 tabular-nums ${
              isOwnerMode
                ? 'bg-amber-950/30 border-amber-400/35'
                : 'bg-midnight/90 border-purple-500/25'
            }`}
          >
            <div>
              <span className="block text-[9px] uppercase tracking-wider font-bold text-purple-300/75">
                Projected Tab Balance
              </span>
              <div className="flex items-baseline gap-1.5 mt-0.5">
                <span className="text-[11px] text-purple-300/60 line-through">
                  {formatPhpCurrency(currentTabBase)}
                </span>
                <span className="font-display font-extrabold text-sm text-white">
                  {formatPhpCurrency(projectedBalancePhp)}
                </span>
              </div>
            </div>
            <span
              className={`px-2.5 py-1 rounded-xl text-xs font-extrabold ${
                isOwnerMode
                  ? 'bg-amber-400/20 text-amber-200 border border-amber-300/40'
                  : 'bg-purple-500/25 text-purple-100 border border-purple-400/40'
              }`}
            >
              -{formatPhpCurrency(computedDiscountPhp)}
            </span>
          </div>
        </div>

        {/* Footer Action */}
        <div className="shrink-0 p-4 border-t border-purple-500/20 bg-plum/95">
          <button
            type="button"
            disabled={!canSubmit}
            onClick={handleConfirm}
            className={`w-full py-3.5 rounded-2xl font-display font-extrabold text-xs tracking-wide transition-all active:scale-[0.98] disabled:opacity-45 disabled:cursor-not-allowed ${
              isOwnerMode
                ? 'bg-gradient-to-r from-amber-500 via-amber-400 to-yellow-500 text-midnight shadow-[0_8px_26px_rgba(245,158,11,0.38)] hover:brightness-110'
                : 'bg-gradient-to-r from-violet-600 via-purple-600 to-fuchsia-600 text-white violet-glow-btn hover:brightness-110'
            }`}
          >
            {isOwnerMode ? 'Apply Comp / Discount Now' : 'Send to Owner for Approval'}
          </button>
        </div>
      </div>
    </div>
  );
}
