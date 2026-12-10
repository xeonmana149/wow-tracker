// Number and time formats for the Raids board, for server and client
// components alike (app/runs/RaidZoneBoard.tsx, app/runs/RaidPlayer.tsx)
export const fmtAmount = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
export const mmss = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}`;
export const reportUrl = (r: { reportCode: string; fightId: number }) => `https://forever.warcraftlogs.com/reports/${r.reportCode}#fight=${r.fightId}`;
