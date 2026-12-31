import React from "react";
import type { PageFilterAdjustments } from "./quickPrintRunner";
import type { PrintScope } from "./spreadLayout";

interface PressroomBarProps {
  viewMode: "single" | "dual";
  onViewModeChange: (mode: "single" | "dual") => void;
  scope: PrintScope;
  onScopeChange: (scope: PrintScope) => void;
  printableCount: number;
  adjustments: PageFilterAdjustments;
  onAdjustChange: (next: PageFilterAdjustments) => void;
  onQuickPrint: () => void;
  onPrintPdf: () => void;
}

export const PressroomBar: React.FC<PressroomBarProps> = ({
  viewMode,
  onViewModeChange,
  scope,
  onScopeChange,
  printableCount,
  adjustments,
  onAdjustChange,
  onQuickPrint,
  onPrintPdf,
}) => {
  const setField = (key: keyof PageFilterAdjustments, value: number) =>
 onAdjustChange({ ...adjustments, [key]: value });

  return (
 <div className="printqr-topbar flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
   <div className="flex flex-wrap items-center gap-2">
     <div className="printqr-seg-rail" role="group" aria-label="Spread view">
       <button
         type="button"
         className="printqr-seg-btn"
         aria-pressed={viewMode === "single"}
         onClick={() => onViewModeChange("single")}
       >
         1-Up
       </button>
       <button
         type="button"
         className="printqr-seg-btn"
         aria-pressed={viewMode === "dual"}
         onClick={() => onViewModeChange("dual")}
       >
         2-Up
       </button>
     </div>

     <div className="printqr-seg-rail" role="group" aria-label="Print scope">
       {(["selected", "all", "all_except_omitted"] as const).map((s) => (
         <button
           key={s}
           type="button"
           className="printqr-seg-btn"
           aria-pressed={scope === s}
           onClick={() => onScopeChange(s)}
         >
           {s === "selected" ? "Selected" : s === "all" ? "All" : "No Omitted"}
         </button>
       ))}
     </div>
   </div>

   <div className="flex flex-wrap items-center gap-3 text-xs">
     <label className="flex items-center gap-1.5">
       <span>Bri</span>
       <input
         type="range"
         min={50}
         max={150}
         value={adjustments.brightness}
         onDoubleClick={() => setField("brightness", 100)}
         onChange={(e) => setField("brightness", Number(e.target.value))}
       />
     </label>
     <label className="flex items-center gap-1.5">
       <span>Con</span>
       <input
         type="range"
         min={50}
         max={200}
         value={adjustments.contrast}
         onDoubleClick={() => setField("contrast", 100)}
         onChange={(e) => setField("contrast", Number(e.target.value))}
       />
     </label>
     <label className="flex items-center gap-1.5">
       <span>Sat</span>
       <input
         type="range"
         min={0}
         max={200}
         value={adjustments.saturation}
         onDoubleClick={() => setField("saturation", 100)}
         onChange={(e) => setField("saturation", Number(e.target.value))}
       />
     </label>
     <button
       type="button"
       className="printqr-btn-ghost printqr-btn-danger"
       onClick={() => onAdjustChange({ brightness: 100, contrast: 100, saturation: 100 })}
     >
       Reset
     </button>
   </div>

   <div className="flex items-center gap-2">
     <button type="button" className="printqr-btn-ghost" onClick={onQuickPrint}>
       Quick Print
     </button>
     <button type="button" className="printqr-btn-primary" onClick={onPrintPdf}>
       <span>Print PDF</span>
       <span className="printqr-count-pill">{printableCount}p</span>
     </button>
   </div>
 </div>
  );
};
