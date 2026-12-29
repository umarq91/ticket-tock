// lib/validation/auth.ts

import { z } from "zod"
import { PRIMARY_TICKETING_ENABLED } from "@/lib/features"

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email("Enter a valid email address")
  .max(
    254,
    "Email address is too long",
  )

const passwordSchema = z
  .string()
  .min(
    8,
    "Password must contain at least 8 characters",
  )
  .max(
    128,
    "Password must contain no more than 128 characters",
  )
  .regex(
    /[a-z]/,
    "Password must contain a lowercase letter",
  )
  .regex(
    /[A-Z]/,
    "Password must contain an uppercase letter",
  )
  .regex(
    /\d/,
    "Password must contain a number",
  )

export const signUpSchema =
  z
    .object({
      name: z
        .string()
        .trim()
        .min(
          2,
          "Name must contain at least 2 characters",
        )
        .max(
          80,
          "Name must contain no more than 80 characters",
        ),

      email: emailSchema,

      password:
        passwordSchema,

      confirmPassword:
        z.string(),

      role: z.enum([
        "customer",
        "promoter",
      ]),

      acceptedTerms:
        z.literal(
          true,
          {
            error:
              "You must accept the platform terms",
          },
        ),

      acceptedPromoterTerms:
        z
          .boolean()
          .default(false),

      // TockMission: optional referral code (typed, or filled in from a
      // /r/<CODE> link).
      referralCode:
        z
          .string()
          .trim()
          .max(32)
          .nullish(),
    })
    .refine(
      (values) =>
        values.password ===
        values.confirmPassword,
      {
        message:
          "Passwords do not match",
        path: [
          "confirmPassword",
        ],
      },
    )
    .superRefine(
      (
        values,
        context,
      ) => {
        if (!PRIMARY_TICKETING_ENABLED && values.role === "promoter") {
          context.addIssue({ code: "custom", path: ["role"], message: "Promoter registration is unavailable." })
        }
        if (
          values.role ===
          "promoter" &&
          !values
            .acceptedPromoterTerms
        ) {
          context.addIssue({
            code: "custom",
            path: [
              "acceptedPromoterTerms",
            ],
            message:
              "You must accept the Promoter Agreement and Payout Policy",
          })
        }
      },
    )

export const signInSchema =
  z.object({
    email: emailSchema,

    password: z
      .string()
      .min(
        1,
        "Enter your password",
      )
      .max(
        128,
        "Password is too long",
      ),
  })

export type SignUpInput =
  z.infer<typeof signUpSchema>

export type SignInInput =
  z.infer<typeof signInSchema>

export const forgotPasswordSchema =
  z.object({
    email: emailSchema,
  })

export const resetPasswordSchema =
  z
    .object({
      token: z
        .string()
        .length(
          64,
          "The password reset link is invalid",
        )
        .regex(
          /^[a-f0-9]+$/i,
          "The password reset link is invalid",
        ),

      password:
        passwordSchema,

      confirmPassword:
        z.string(),
    })
    .refine(
      (values) =>
        values.password ===
        values.confirmPassword,
      {
        message:
          "Passwords do not match",
        path: [
          "confirmPassword",
        ],
      },
    )

export type ForgotPasswordInput =
  z.infer<
    typeof forgotPasswordSchema
  >

export type ResetPasswordInput =
  z.infer<
    typeof resetPasswordSchema
  >

export const updateProfileSchema =
  z.object({
    name: z
      .string()
      .trim()
      .min(
        2,
        "Name must contain at least 2 characters",
      )
      .max(
        80,
        "Name must contain no more than 80 characters",
      ),
  })

export const changePasswordSchema =
  z
    .object({
      currentPassword: z
        .string()
        .min(
          1,
          "Enter your current password",
        )
        .max(128),

      newPassword:
        passwordSchema,

      confirmPassword:
        z.string(),
    })
    .refine(
      (values) =>
        values.newPassword ===
        values.confirmPassword,
      {
        message:
          "Passwords do not match",
        path: [
          "confirmPassword",
        ],
      },
    )
    .refine(
      (values) =>
        values.currentPassword !==
        values.newPassword,
      {
        message:
          "Your new password must be different",
        path: [
          "newPassword",
        ],
      },
    )

export const verifyEmailSchema =
  z.object({
    token: z
      .string()
      .length(
        64,
        "The verification link is invalid",
      )
      .regex(
        /^[a-f0-9]+$/i,
        "The verification link is invalid",
      ),
  })