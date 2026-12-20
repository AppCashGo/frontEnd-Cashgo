import { z } from "zod";
import { businessCategoryOptions } from "@/shared/constants/business-categories";

type RegisterCompleteSchemaMessages = {
  fullNameRequired: string;
  businessNameRequired: string;
  categoryRequired: string;
  locationRequired: string;
  phoneInvalid: string;
  passwordMinLength: string;
  passwordConfirmationRequired: string;
  passwordsMismatch: string;
};

export function createRegisterCompleteSchema(
  messages: RegisterCompleteSchemaMessages,
) {
  return z.object({
    fullName: z.string().trim().min(2, messages.fullNameRequired),
    city: z.string().trim().min(2, messages.locationRequired).max(120),
    businessName: z.string().trim().min(2, messages.businessNameRequired),
    businessCategory: z.enum(businessCategoryOptions, {
      error: messages.categoryRequired,
    }),
    sellerCode: z.string().trim().max(80).optional().or(z.literal("")),
    businessPhone: z.string().trim().regex(/^\+?[0-9 ()-]{7,25}$/, messages.phoneInvalid).or(z.literal("")),
    password: z.string().min(8, messages.passwordMinLength),
    confirmPassword: z.string().min(1, messages.passwordConfirmationRequired),
  }).refine((values) => values.password === values.confirmPassword, {
    message: messages.passwordsMismatch,
    path: ["confirmPassword"],
  });
}

export type RegisterCompleteValues = z.infer<
  ReturnType<typeof createRegisterCompleteSchema>
>;
