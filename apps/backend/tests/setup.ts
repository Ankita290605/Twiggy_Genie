process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'error';
process.env.DATABASE_URL =
  process.env.DATABASE_URL || 'postgresql://test:test@localhost:5432/twiggy_genie_test';
process.env.JWT_SECRET =
  process.env.JWT_SECRET || 'test-only-jwt-secret-key-at-least-32-characters-long';
process.env.JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '1h';
process.env.JWT_ISSUER = process.env.JWT_ISSUER || 'twiggy-genie-api-test';
process.env.JWT_AUDIENCE = process.env.JWT_AUDIENCE || 'twiggy-genie-clients-test';
process.env.BCRYPT_SALT_ROUNDS = process.env.BCRYPT_SALT_ROUNDS || '4';
