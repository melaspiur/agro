
// A custom error class for Firestore permission errors. This is used to
// provide more context to the user when a permission error occurs.
export type SecurityRuleContext = {
  path: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete' | 'write';
  requestResourceData?: any;
};

export class FirestorePermissionError extends Error {
  public context: SecurityRuleContext;
  constructor(context: SecurityRuleContext) {
    let message = 'FirestoreError: Missing or insufficient permissions: The following request was denied by Firestore Security Rules:\n';
    message += JSON.stringify(
      {
        context,
      },
      null,
      2
    );
    super(message);
    this.name = 'FirestorePermissionError';
    this.context = context;
  }
}
