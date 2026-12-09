export type CombatTableCellPresentation = { text: string; tone: string };
export declare function validateCombatTables(data: any): any;
export declare function percentPresentation(value: unknown): CombatTableCellPresentation;
export declare function movementPresentation(cost: unknown): CombatTableCellPresentation;
export declare function counterTitle(attacker: string, defender: string, percent: unknown, reversePercent: unknown): string;
export declare function suitabilityTitle(className: string, terrainName: string, cell: any): string;
