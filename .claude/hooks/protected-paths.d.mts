export declare const CONSENT: readonly RegExp[];
export declare const PROTECTED: readonly RegExp[];
export declare function isProtected(rel: string): boolean;
export declare function needsConsent(rel: string): boolean;
