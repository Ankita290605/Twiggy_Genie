export interface GenieEvent {
  kind: 'tool_start' | 'tool_result' | 'tool_failure' | 'catalogue' | 'cart_updated' | 'confirmation_required' | 'order_placed' | 'execution_error' | 'complete';
  toolCallId?: string;
  tool?: string;
  code?: string;
  data?: Record<string, unknown>;
}
