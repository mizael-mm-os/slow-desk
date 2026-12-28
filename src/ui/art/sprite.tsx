import { DripperSymbol } from "./dripper";
import { FiltersSymbol } from "./filters";
import { LampSymbol } from "./lamp";
import { MugSymbol } from "./mug";
import { NotebookSymbol } from "./notebook";
import { NoticeSymbol } from "./notice";
import { PenSymbol } from "./pen";
import { PlugSymbol } from "./plug";
import { RefillsSymbol } from "./refills";
import { SetSymbol } from "./set";
import { BankSymbol } from "./bank";
import { Shading } from "./shading";
import { TimerSymbol } from "./timer";
import { TraySymbol } from "./tray";

export function Sprite() {
  return (
    <svg className="sprite" width="0" height="0" aria-hidden="true">
      <defs>
        <Shading />
        <BankSymbol />
        <MugSymbol />
        <LampSymbol />
        <DripperSymbol />
        <FiltersSymbol />
        <NotebookSymbol />
        <PenSymbol />
        <RefillsSymbol />
        <TimerSymbol />
        <TraySymbol />
        <SetSymbol />
        <NoticeSymbol />
        <PlugSymbol />
      </defs>
    </svg>
  );
}
