// Registry of engine layers. WE-M1.0 records which layers exist and which are
// deliberately deferred; it does not implement document behaviour (see WE-M1.1-Directive).
export const DEFERRED = 'deferred';
export const IMPLEMENTED = 'implemented';

export interface LayerRecord {
    layer: string;
    status: string;
    milestone: string;
    note: string;
}
