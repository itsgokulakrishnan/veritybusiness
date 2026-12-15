CREATE TABLE business_support_requests (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  topic text NOT NULL CHECK (
    topic IN (
      'Review Moderation & Trust Policy',
      'API & Webhook Integration',
      'Billing & Plan Seats',
      'Branch Verification'
    )
  ),
  subject text NOT NULL CHECK (char_length(subject) BETWEEN 3 AND 160),
  details text NOT NULL CHECK (char_length(details) BETWEEN 10 AND 5000),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX business_support_requests_created_at_idx
  ON business_support_requests (created_at DESC);
