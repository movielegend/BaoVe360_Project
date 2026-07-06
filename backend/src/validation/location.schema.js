'use strict';

const { z } = require('zod');

const locationUpdateSchema = z.object({
  lat:      z.coerce.number({ required_error: 'lat là bắt buộc' }),
  lng:      z.coerce.number({ required_error: 'lng là bắt buộc' }),
  accuracy: z.coerce.number().optional().nullable(),
});

module.exports = { locationUpdateSchema };
