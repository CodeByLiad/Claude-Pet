export type PetState = 'ready' | 'working' | 'waiting' | 'done';
export type HookEvent = 'SessionStart' | 'UserPromptSubmit' | 'PreToolUse' | 'PostToolUse' | 'Notification' | 'Stop' | 'SessionEnd';
export interface HookInput { hook_event_name?: string; session_id?: string; transcript_path?: string; cwd?: string; tool_name?: string; tool_input?: Record<string, unknown>; message?: string; notification_type?: string; }
export interface SessionRecord { version: 1; sessionId: string; state: PetState; since: number; workStart: number; updated: number; tool: string; detail: string; request: string; cwd: string; project: string; branch: string; transcriptPath: string; pidChain: number[]; claudePid: number | null; }
export interface PetView { mood: PetState; title: string; detail: string; full: string; since: number; sessionCount: number; }
export interface SessionContext { project: string; branch: string; pidChain: number[]; claudePid: number | null; }
