import type {
    IEvent,
} from "@/models/Event"
import PriceDropSchedule from "@/models/PriceDropSchedule"
import TicketTier from "@/models/TicketTier"

import type {
    HydratedDocument,
} from "mongoose"

export interface EventValidationIssue {
    code: string
    field: string
}

export async function validateEventForSubmission(
    event:
        HydratedDocument<IEvent>,
) {
    const issues:
        EventValidationIssue[] =
        []

    const now =
        new Date()

    const sourceContent =
        event.sourceLocale ===
            "en"
            ? event.content?.en
            : event.content?.es

    if (!sourceContent) {
        issues.push({
            code:
                "source_content_missing",
            field:
                "content",
        })
    }

    // No cover image needed: events without one get the branded default
    // cover (lib/events/defaultCover.tsx).

    if (
        event.startsAt <=
        now
    ) {
        issues.push({
            code:
                "event_start_must_be_future",
            field:
                "startsAt",
        })
    }

    if (
        event.endsAt &&
        event.endsAt <=
        event.startsAt
    ) {
        issues.push({
            code:
                "invalid_event_end",
            field:
                "endsAt",
        })
    }

    if (
        event.salesEndAt &&
        event.salesEndAt <=
        now
    ) {
        issues.push({
            code:
                "event_sales_already_ended",
            field:
                "salesEndAt",
        })
    }

    const tiers =
        await TicketTier.find({
            eventId:
                event._id,
        })

    if (
        tiers.length === 0
    ) {
        issues.push({
            code:
                "ticket_tier_required",
            field:
                "ticketTiers",
        })
    }

    for (
        const tier of tiers
    ) {
        if (
            tier.totalQuantity <=
            0
        ) {
            issues.push({
                code:
                    "invalid_tier_quantity",
                field:
                    `ticketTiers.${tier._id}`,
            })
        }

        if (
            tier.currentPrice <
            tier.minimumPrice ||
            tier.currentPrice >
            tier.originalPrice
        ) {
            issues.push({
                code:
                    "invalid_tier_price",
                field:
                    `ticketTiers.${tier._id}`,
            })
        }

        if (
            tier.salesEndAt &&
            tier.salesEndAt <=
            now
        ) {
            issues.push({
                code:
                    "tier_sales_already_ended",
                field:
                    `ticketTiers.${tier._id}`,
            })
        }
    }

    const schedules =
        await PriceDropSchedule.find({
            eventId:
                event._id,
        })

    for (
        const schedule of
        schedules
    ) {
        if (
            schedule.endAt <=
            now
        ) {
            issues.push({
                code:
                    "pricing_schedule_already_ended",
                field:
                    `pricingSchedules.${schedule._id}`,
            })
        }

        if (
            (
                schedule.trigger ===
                "time" ||
                schedule.trigger ===
                "time_or_inventory"
            ) &&
            !schedule.intervalMinutes
        ) {
            issues.push({
                code:
                    "pricing_interval_missing",
                field:
                    `pricingSchedules.${schedule._id}`,
            })
        }

        if (
            (
                schedule.trigger ===
                "inventory" ||
                schedule.trigger ===
                "time_or_inventory"
            ) &&
            !schedule.inventoryStep
        ) {
            issues.push({
                code:
                    "inventory_step_missing",
                field:
                    `pricingSchedules.${schedule._id}`,
            })
        }
    }

    return {
        valid:
            issues.length === 0,

        issues,

        tiers,

        schedules,
    }
}