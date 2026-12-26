/**
 * Parts of SikLo that can be turned off without removing them.
 *
 * ASSISTANT covers the whole Ask SikLo screen: the tab that opens it, the link
 * to it from Insights, and the screen itself. With false, anyone who reaches it
 * from an old history entry is sent back to Today.
 *
 * (lib/localModel.ts has its own switch, FULL_AI, for the on-device model that
 * can say an answer another way. The assistant is complete without it.)
 */
export const ASSISTANT = true;
