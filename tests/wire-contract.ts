import type * as Gui from '../src/types';
import type * as Commands from '../node_modules/.cache/endstate-wire/commands';
import type * as Envelope from '../node_modules/.cache/endstate-wire/envelope';
import type * as State from '../node_modules/.cache/endstate-wire/state';

type DifferentFields<Consumer, Producer> = Record<
  Exclude<keyof Consumer, keyof Producer> | Exclude<keyof Producer, keyof Consumer>,
  never
>;

// Go flattens the embedded struct when it writes JSON. Tygo keeps it as a field.
type EngineApply = Omit<Commands.ApplyResult, 'ConfigResultFields'> & Commands.ConfigResultFields;
type GuiReportRow = NonNullable<Gui.EndstateReportData['reports']>[number];

export const wireContract = {
  error: {},
  backupStatus: {},
  verify: {},
  report: {},
  reportRow: {},
  apply: {},
} satisfies {
  error: DifferentFields<Gui.EndstateError, Envelope.Error>;
  backupStatus: DifferentFields<Gui.BackupStatusData, Commands.StatusResult>;
  verify: DifferentFields<Gui.EndstateVerifyData, Commands.VerifyResult>;
  report: DifferentFields<Gui.EndstateReportData, Commands.ReportResult>;
  reportRow: DifferentFields<GuiReportRow, State.RunRecord>;
  apply: DifferentFields<Gui.EndstateApplyData, EngineApply>;
};
