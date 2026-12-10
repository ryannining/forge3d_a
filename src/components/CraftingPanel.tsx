import React from 'react';
import { Hammer, Wrench } from 'lucide-react';
import { ITEMS, RECIPES, SCRAP_DEFS } from '../data/itemsAndRecipes';
import { t } from '../i18n/translations';
import { Language, PartyMember, ScrapId } from '../types/game';
import { canCraftRecipe, getBestSkill } from '../utils/gameLogic';
import { soundFX } from '../utils/sound';

interface CraftingPanelProps {
  language: Language;
  scrap: Record<ScrapId, number>;
  inventory: Record<string, number>;
  party: PartyMember[];
  inField: boolean;
  onCraft: (recipeId: string) => void;
}

export const CraftingPanel: React.FC<CraftingPanelProps> = ({
  language,
  scrap,
  inventory,
  party,
  inField,
  onCraft,
}) => {
  const bestScrapSkill = getBestSkill(party, 'scrapcraft');
  const visibleRecipes = inField ? RECIPES.filter((r) => r.fieldCraftable) : RECIPES;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-[#2D3643]">
        <div>
          <h2 className="font-display text-xl font-bold text-amber-400 flex items-center gap-2">
            {inField ? <Wrench className="w-5 h-5" /> : <Hammer className="w-5 h-5" />}
            <span>{inField ? t(language, 'craftFieldTitle') : t(language, 'craftTitle')}</span>
          </h2>
          <p className="text-sm text-slate-400 mt-1">
            {inField ? t(language, 'fieldOnlyNote') : t(language, 'craftSubtitle')}
          </p>
        </div>
        <div className="text-xs font-mono-tabular text-slate-300">
          {t(language, 'skillScrap')} Max: <span className="text-amber-400 font-semibold">Lv.{bestScrapSkill}</span>
        </div>
      </div>

      <div>
        <h3 className="text-xs font-mono-tabular text-slate-400 mb-3">
          {t(language, 'scrapStockTitle')}
        </h3>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {(Object.keys(SCRAP_DEFS) as ScrapId[]).map((sid) => {
            const def = SCRAP_DEFS[sid];
            const count = scrap[sid] ?? 0;
            return (
              <div
                key={sid}
                className="p-3 bg-[#0B0D10] border border-[#2D3643] flex flex-col justify-between"
              >
                <div className="flex items-center justify-between text-xs font-mono-tabular">
                  <span className="text-slate-400">{def.code}</span>
                  <span className={count > 0 ? 'text-amber-400 font-semibold' : 'text-slate-600'}>
                    x{count}
                  </span>
                </div>
                <div className="text-xs text-slate-200 mt-1.5 leading-snug">
                  {def.name[language]}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {visibleRecipes.map((recipe) => {
          const item = ITEMS[recipe.resultItemId];
          if (!item) return null;
          const check = canCraftRecipe(recipe, scrap, party, inField);
          const ownedQty = inventory[item.id] ?? 0;

          return (
            <div
              key={recipe.id}
              className="p-4 bg-[#0B0D10] border border-[#2D3643] flex flex-col justify-between gap-3"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h4 className="font-display font-semibold text-sm text-slate-100">
                      {item.name[language]}
                    </h4>
                    <div className="text-xs font-mono-tabular text-slate-400 mt-0.5">
                      <span>{item.category.toUpperCase()}</span>
                      <span aria-hidden="true"> · </span>
                      <span>Lv.{recipe.requiredScrapcraftLevel}</span>
                      {ownedQty > 0 && (
                        <>
                          <span aria-hidden="true"> · </span>
                          <span className="text-emerald-400">Bag: {ownedQty}</span>
                        </>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={!check.ok}
                    onClick={() => {
                      soundFX.playCraft();
                      onCraft(recipe.id);
                    }}
                    className={`px-3 py-1.5 text-xs font-display font-semibold whitespace-nowrap shrink-0 transition-colors ${
                      check.ok
                        ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                        : 'bg-[#1C222B] text-slate-500 border border-[#2D3643] cursor-not-allowed'
                    }`}
                  >
                    {check.ok
                      ? t(language, 'craftBtn')
                      : check.reason === 'skill'
                      ? t(language, 'skillLow')
                      : t(language, 'missingScrap')}
                  </button>
                </div>
                <p className="text-xs text-slate-300 mt-2 leading-relaxed">
                  {item.description[language]}
                </p>
              </div>

              <div className="pt-2 border-t border-[#1E242E] flex flex-wrap gap-x-3 gap-y-1 text-xs font-mono-tabular">
                {Object.entries(recipe.requiredScrap).map(([sid, reqQty]) => {
                  const have = scrap[sid as ScrapId] ?? 0;
                  const need = reqQty ?? 0;
                  const enough = have >= need;
                  return (
                    <span
                      key={sid}
                      className={enough ? 'text-slate-300' : 'text-red-400'}
                    >
                      {SCRAP_DEFS[sid as ScrapId].name[language]} {have}/{need}
                    </span>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
