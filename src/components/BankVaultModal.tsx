import React, { useState } from 'react';
import { ArrowDownToLine, ArrowUpFromLine, Landmark, X } from 'lucide-react';
import { BATTLE_ITEMS, InventorySlot, SquadMemberState } from '../engine/battleSystem';
import { BANK_VAULT_CAPACITY, BankState } from '../engine/missionSystem';
import { Language } from '../types/game';
import { soundFX } from '../utils/sound';

interface BankVaultModalProps {
  language: Language;
  squad: SquadMemberState[];
  bank: BankState;
  /** Deposit 1 unit dari inventaris anggota ke vault. */
  onDeposit: (memberId: string, itemId: string) => void;
  /** Tarik 1 unit dari vault ke inventaris komandan (squad[0]). */
  onWithdraw: (itemId: string) => void;
  onClose: () => void;
}

const ItemName: React.FC<{ language: Language; itemId: string }> = ({ language, itemId }) => {
  const def = BATTLE_ITEMS[itemId];
  return <>{def ? (language === 'id' ? def.nameId : def.nameEn) : itemId}</>;
};

export const BankVaultModal: React.FC<BankVaultModalProps> = ({
  language,
  squad,
  bank,
  onDeposit,
  onWithdraw,
  onClose,
}) => {
  const [withdrawMemberId, setWithdrawMemberId] = useState<string>('player');
  const usedSlots = bank.vault.length;
  const vaultFull = usedSlots >= BANK_VAULT_CAPACITY;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-2.5 md:p-5"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          soundFX.playClick();
          onClose();
        }
      }}
    >
      <div className="w-full max-w-4xl max-h-[92vh] bg-[#0E1117] border border-[#2D3643] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-4 md:px-5 py-3 bg-[#14181F] border-b border-[#2D3643] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 bg-[#0B0D10] border border-cyan-500/60 flex items-center justify-center">
              <Landmark className="w-5 h-5 text-cyan-300" />
            </div>
            <div>
              <h2 className="font-display font-bold text-sm md:text-base text-slate-100">
                {language === 'id' ? 'Bank Deposit Primus' : 'Primus Deposit Bank'}
              </h2>
              <div className="text-[11px] text-slate-400">
                {language === 'id'
                  ? 'Barang di vault 100% aman saat misi gagal.'
                  : 'Vault items are 100% safe on mission failure.'}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="px-3 py-1.5 bg-[#0B0D10] border border-cyan-500/50 text-xs font-mono-tabular text-cyan-300 font-bold tabular-nums">
              {usedSlots}/{BANK_VAULT_CAPACITY} {language === 'id' ? 'slot' : 'slots'}
            </div>
            <button
              type="button"
              onClick={() => {
                soundFX.playClick();
                onClose();
              }}
              className="px-2.5 py-1.5 bg-[#0B0D10] border border-[#2D3643] hover:border-amber-400 text-xs font-mono-tabular text-slate-300 flex items-center gap-1"
            >
              <X className="w-3.5 h-3.5" />
              <span>{language === 'id' ? 'Tutup' : 'Close'}</span>
            </button>
          </div>
        </div>

        {/* Withdraw recipient selector */}
        <div className="px-4 py-2 bg-[#11151C] border-b border-[#222935] flex items-center gap-1.5 flex-wrap">
          <span className="text-[10px] font-mono-tabular text-slate-500 uppercase mr-1">
            {language === 'id' ? 'Penarikan masuk ke tas:' : 'Withdraw into bag:'}
          </span>
          {squad.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => {
                soundFX.playClick();
                setWithdrawMemberId(m.id);
              }}
              className={`px-2.5 py-1 text-[11px] font-mono-tabular border ${
                withdrawMemberId === m.id
                  ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200 font-bold'
                  : 'bg-[#0B0D10] border-[#2D3643] text-slate-400 hover:border-slate-400'
              }`}
            >
              {m.name.split(' ')[0]}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-4 md:p-5 bg-[#0B0D10] grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* VAULT */}
          <section className="space-y-2">
            <div className="text-[10px] font-mono-tabular text-slate-500 uppercase flex items-center gap-1.5">
              <ArrowDownToLine className="w-3.5 h-3.5 text-cyan-300" />
              <span>{language === 'id' ? 'Isi Vault' : 'Vault Contents'}</span>
            </div>
            {bank.vault.length === 0 ? (
              <div className="p-6 bg-[#14181F] border border-[#262E3A] text-center text-xs text-slate-400">
                {language === 'id'
                  ? 'Vault kosong. Deposit aset berharga sebelum berangkat misi.'
                  : 'Vault empty. Deposit valuables before heading out on missions.'}
              </div>
            ) : (
              bank.vault.map((slot: InventorySlot) => (
                <div
                  key={slot.itemId}
                  className="px-3 py-2 bg-[#14181F] border border-[#262E3A] flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="font-display font-semibold text-xs text-slate-200 truncate">
                      <ItemName language={language} itemId={slot.itemId} />
                    </div>
                    <div className="text-[10px] font-mono-tabular text-cyan-300 font-bold">×{slot.qty}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      soundFX.playCoinPickup();
                      onWithdraw(slot.itemId);
                    }}
                    className="px-2.5 py-1.5 bg-cyan-500/15 border border-cyan-400 hover:bg-cyan-500 hover:text-slate-950 text-cyan-200 text-[11px] font-display font-bold shrink-0"
                  >
                    {language === 'id' ? 'Tarik 1' : 'Withdraw 1'}
                  </button>
                </div>
              ))
            )}
          </section>

          {/* SQUAD INVENTORIES */}
          <section className="space-y-2">
            <div className="text-[10px] font-mono-tabular text-slate-500 uppercase flex items-center gap-1.5">
              <ArrowUpFromLine className="w-3.5 h-3.5 text-amber-300" />
              <span>{language === 'id' ? 'Tas Regu (Deposit)' : 'Squad Bags (Deposit)'}</span>
            </div>
            {squad.map((m) => (
              <div key={m.id} className="p-2.5 bg-[#14181F] border border-[#262E3A] space-y-1.5">
                <div className="text-[11px] font-display font-bold text-slate-200">{m.name}</div>
                {m.inventory.length === 0 && (
                  <div className="text-[10px] font-mono-tabular text-slate-500">
                    {language === 'id' ? 'Tas kosong.' : 'Empty bag.'}
                  </div>
                )}
                {m.inventory.map((slot) => (
                  <div key={slot.itemId} className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-300 truncate">
                      <ItemName language={language} itemId={slot.itemId} />{' '}
                      <span className="text-amber-300 font-mono-tabular">×{slot.qty}</span>
                      {m.equippedWeaponId === slot.itemId && (
                        <span className="ml-1.5 text-[9px] text-sky-300 font-mono-tabular">
                          ({language === 'id' ? 'dipakai' : 'equipped'})
                        </span>
                      )}
                    </span>
                    <button
                      type="button"
                      disabled={vaultFull}
                      title={vaultFull ? (language === 'id' ? 'Vault penuh' : 'Vault full') : undefined}
                      onClick={() => {
                        soundFX.playCraft();
                        onDeposit(m.id, slot.itemId);
                      }}
                      className="px-2 py-1 bg-amber-500/15 border border-amber-400/70 hover:bg-amber-500 hover:text-slate-950 text-amber-300 text-[10px] font-display font-bold shrink-0 disabled:opacity-30 disabled:cursor-not-allowed"
                    >
                      +1
                    </button>
                  </div>
                ))}
              </div>
            ))}
          </section>
        </div>
      </div>
    </div>
  );
};
