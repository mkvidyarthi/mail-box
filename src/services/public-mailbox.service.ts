/**
 * Public Mailbox Service
 *
 * Handles public mailbox access and creation without authentication.
 * This service enables disposable email functionality similar to YOPmail.
 */

import { validateUsernameOrEmail } from "@/lib/abuse-protection";
import { DEFAULT_DOMAIN } from "@/lib/constants";
import { MailboxAddressRepository } from "@/repositories/mailbox-address.repository";
import type { MailboxAddress } from "@/types";

export const PublicMailboxService = {
  /**
   * Get an existing mailbox or create a new one if it doesn't exist
   * @param address - Email address to get or create
   * @param ipAddress - IP address of the requester for tracking
   * @returns The mailbox address
   */
  async getOrCreateMailbox(address: string, ipAddress?: string): Promise<MailboxAddress> {
    // Validate email format and check for reserved addresses
    // Accept both full emails and usernames (will be normalized)
    const validation = validateUsernameOrEmail(address, DEFAULT_DOMAIN);
    if (!validation.valid) {
      throw new Error(validation.error);
    }

    const normalizedAddress = validation.normalizedAddress || address;

    // Try to find existing mailbox
    const existing = await MailboxAddressRepository.findByAddress(normalizedAddress);
    if (existing) {
      // Update access time
      await MailboxAddressRepository.updateAccessedAt(existing.id);
      return existing;
    }

    // Create new mailbox
    return MailboxAddressRepository.create({
      address: normalizedAddress,
      displayName: undefined,
      isActive: true,
      createdFromIp: ipAddress,
    });
  },

  /**
   * Auto-create a mailbox from an incoming email webhook
   * This is used when emails arrive for mailboxes that don't exist yet
   * @param address - Full email address from the incoming email
   * @returns The mailbox address (existing or newly created)
   */
  async autoCreateMailboxFromEmail(address: string): Promise<MailboxAddress> {
    // Extract domain from the email address
    const emailDomain = address.split("@")[1]?.toLowerCase();

    // Validate the email address using its own domain
    const validation = validateUsernameOrEmail(address, emailDomain || DEFAULT_DOMAIN);
    if (!validation.valid) {
      throw new Error(validation.error);
    }

    const normalizedAddress = validation.normalizedAddress || address.toLowerCase();

    // Try to find existing mailbox
    const existing = await MailboxAddressRepository.findByAddress(normalizedAddress);
    if (existing) {
      // Update access time
      await MailboxAddressRepository.updateAccessedAt(existing.id);
      return existing;
    }

    // Create new mailbox without IP tracking (webhook origin)
    return MailboxAddressRepository.create({
      address: normalizedAddress,
      displayName: undefined,
      isActive: true,
      createdFromIp: "webhook",
    });
  },

  /**
   * Get mailbox information without authentication
   * @param address - Email address to look up
   * @returns The mailbox address or null if not found
   */
  async getMailbox(address: string): Promise<MailboxAddress | null> {
    // Normalize the address first
    const validation = validateUsernameOrEmail(address, DEFAULT_DOMAIN);
    const normalizedAddress = validation.normalizedAddress || address;

    const mailbox = await MailboxAddressRepository.findByAddress(normalizedAddress, true);
    if (!mailbox) {
      return null;
    }

    // Update access time
    await MailboxAddressRepository.updateAccessedAt(mailbox.id);

    return mailbox;
  },

  /**
   * Validate that an address can be used for public mailbox creation
   * @param address - Email address to validate
   * @returns Validation result
   */
  async validateAddressForCreation(address: string): Promise<{
    valid: boolean;
    error?: string;
  }> {
    // Check email format and reserved addresses
    const validation = validateUsernameOrEmail(address, DEFAULT_DOMAIN);
    if (!validation.valid) {
      return validation;
    }

    const normalizedAddress = validation.normalizedAddress || address;

    // Check if mailbox already exists
    const existing = await MailboxAddressRepository.findByAddress(normalizedAddress);
    if (existing) {
      return {
        valid: false,
        error: "Mailbox address already exists",
      };
    }

    return { valid: true };
  },

  /**
   * Update the last access time for a mailbox
   * @param address - Email address to update
   */
  async updateAccessTime(address: string): Promise<void> {
    const validation = validateUsernameOrEmail(address, DEFAULT_DOMAIN);
    const normalizedAddress = validation.normalizedAddress || address;

    const mailbox = await MailboxAddressRepository.findByAddress(normalizedAddress);
    if (mailbox) {
      await MailboxAddressRepository.updateAccessedAt(mailbox.id);
    }
  },
};
