import { z } from 'zod';

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export const contactInputSchema = z.object({
  id: z.string(),
  name: z.string().trim().min(1, 'Contact name is required').max(120),
  designation: z.string().max(80).optional().or(z.literal('')),
  email: z
    .string()
    .trim()
    .email('Enter a valid email address')
    .max(150)
    .optional()
    .or(z.literal('')),
  phone: z.string().max(40).optional().or(z.literal('')),
  isPrimary: z.boolean()
});

export const addressInputSchema = z.object({
  id: z.string(),
  addressType: z.enum(['BILLING', 'SERVICE', 'BOTH']),
  line1: z.string().trim().min(1, 'Address line 1 is required').max(200),
  line2: z.string().max(200).optional().or(z.literal('')),
  city: z.string().max(80).optional().or(z.literal('')),
  state: z.string().max(80).optional().or(z.literal('')),
  stateCode: z
    .string()
    .trim()
    .refine((v) => v === '' || /^[0-9]{2}$/.test(v), 'State code must be 2 digits')
    .optional()
    .or(z.literal('')),
  pincode: z.string().max(12).optional().or(z.literal('')),
  isDefault: z.boolean()
});

export const clientInputSchema = z.object({
  name: z.string().trim().min(1, 'Client company name is required').max(200),
  gstin: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .refine((v) => v === '' || GSTIN_REGEX.test(v), 'GSTIN must be 15 valid characters (e.g. 07ABCDE1234F1Z5)')
    .optional()
    .or(z.literal('')),
  stateCode: z
    .string()
    .trim()
    .refine((v) => v === '' || /^[0-9]{2}$/.test(v), 'State code must be 2 digits (e.g. 07)')
    .optional()
    .or(z.literal('')),
  notes: z.string().max(2000).optional().or(z.literal('')),
  contacts: z.array(contactInputSchema),
  addresses: z.array(addressInputSchema)
});

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required'),
    newPassword: z.string().min(10, 'New password must be at least 10 characters').max(100),
    confirmPassword: z.string()
  })
  .refine((d) => d.newPassword === d.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword']
  });
