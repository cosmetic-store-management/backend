export type BatchExpirySeverity =
  | "expired"
  | "critical_30d"
  | "warning_60d"
  | "notice_90d";

export interface ClassifiedBatchExpiry {
  daysRemaining: number;
  severity: BatchExpirySeverity;
  atRiskValue: number;
}

/**
 * Pure Domain Class (1 file = 1 business rule):
 * Phân loại mức độ rủi ro hạn sử dụng lô mỹ phẩm (FEFO).
 */
export class BatchExpiryClassifier {
  static classify(
    expiryDate: Date,
    remainingQty: number,
    importPrice: number,
    now: Date = new Date(),
  ): ClassifiedBatchExpiry {
    const daysRemaining = Math.ceil(
      (expiryDate.getTime() - now.getTime()) / (24 * 60 * 60 * 1000),
    );

    let severity: BatchExpirySeverity;
    if (daysRemaining <= 0) {
      severity = "expired";
    } else if (daysRemaining <= 30) {
      severity = "critical_30d";
    } else if (daysRemaining <= 60) {
      severity = "warning_60d";
    } else {
      severity = "notice_90d";
    }

    return {
      daysRemaining,
      severity,
      atRiskValue: Math.max(0, remainingQty) * Math.max(0, importPrice),
    };
  }
}
