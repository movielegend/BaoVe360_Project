'use strict';

/**
 * validate({ body?, params?, query? }) — Zod validation middleware factory.
 *
 * Usage:
 *   app.post('/api/foo', authMiddleware, validate({ body: mySchema }), async (req, res) => { ... })
 *
 * On success:  parsed (coerced) data replaces req.body / req.params / req.query.
 * On failure:  returns 400 { error: "<first message>", errors: [{ field, message }] }
 */
function validate({ body: bodySchema, params: paramsSchema, query: querySchema } = {}) {
  return function validationMiddleware(req, res, next) {
    const allErrors = [];

    if (bodySchema) {
      const r = bodySchema.safeParse(req.body);
      if (!r.success) {
        allErrors.push(...r.error.issues);
      } else {
        req.body = r.data;
      }
    }

    if (paramsSchema) {
      const r = paramsSchema.safeParse(req.params);
      if (!r.success) {
        allErrors.push(...r.error.issues);
      } else {
        req.params = r.data;
      }
    }

    if (querySchema) {
      const r = querySchema.safeParse(req.query);
      if (!r.success) {
        allErrors.push(...r.error.issues);
      } else {
        req.query = r.data;
      }
    }

    if (allErrors.length > 0) {
      return res.status(400).json({
        error:  allErrors[0].message,
        errors: allErrors.map(e => ({
          field:   e.path.join('.'),
          message: e.message,
        })),
      });
    }

    next();
  };
}

module.exports = { validate };
