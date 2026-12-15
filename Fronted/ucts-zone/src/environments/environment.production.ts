export const environment = {
  production: true,
  // CloudFront routes /data/* to the independent S3 catalog bucket.
  researchCatalogUrl: '/data/papers.json',
} as const;
