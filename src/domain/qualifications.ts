import type { CardDefinition, StorageAdapter } from './types';

export const CARD_QUALIFICATIONS_STORAGE_KEY = 'whichcard:card-qualifications';

function getDefaultCardQualifications(card: CardDefinition): string[] {
  const qualifications = card.qualifications;
  if (!qualifications || qualifications.length === 0) {
    return [];
  }

  const defaults: string[] = [];
  const handledGroups = new Set<string>();

  for (const qual of qualifications) {
    if (!qual.group) {
      if (qual.defaultSelected) {
        defaults.push(qual.id);
      }
      continue;
    }

    if (handledGroups.has(qual.group)) {
      continue;
    }
    handledGroups.add(qual.group);

    const groupMembers = qualifications.filter((q) => q.group === qual.group);
    const chosen =
      groupMembers.find((q) => q.defaultSelected) ?? groupMembers[0];
    if (chosen) {
      defaults.push(chosen.id);
    }
  }

  return defaults;
}

export function resolveCardQualifications(
  card: CardDefinition,
  selectedByCard?: Record<string, string[]>,
): string[] {
  if (
    selectedByCard &&
    Object.prototype.hasOwnProperty.call(selectedByCard, card.id)
  ) {
    return [...(selectedByCard[card.id] ?? [])];
  }
  return getDefaultCardQualifications(card);
}

export function toggleCardQualification(
  card: CardDefinition,
  currentSelectedIds: readonly string[],
  qualificationId: string,
): string[] {
  const qualifications = card.qualifications ?? [];
  const target = qualifications.find((q) => q.id === qualificationId);
  if (!target) {
    return [...currentSelectedIds];
  }

  if (target.group) {
    const sameGroupIds = new Set(
      qualifications
        .filter((q) => q.group === target.group)
        .map((q) => q.id),
    );
    const remaining = currentSelectedIds.filter((id) => !sameGroupIds.has(id));
    return [...remaining, target.id];
  }

  if (currentSelectedIds.includes(target.id)) {
    return currentSelectedIds.filter((id) => id !== target.id);
  }
  return [...currentSelectedIds, target.id];
}

export function loadCardQualifications(
  storage: StorageAdapter,
): Record<string, string[]> {
  const raw = storage.getItem(CARD_QUALIFICATIONS_STORAGE_KEY);
  if (!raw) {
    return {};
  }

  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }

    const result: Record<string, string[]> = {};
    for (const [cardId, value] of Object.entries(
      parsed as Record<string, unknown>,
    )) {
      if (
        Array.isArray(value) &&
        value.every((item): item is string => typeof item === 'string')
      ) {
        result[cardId] = value;
      }
    }
    return result;
  } catch {
    return {};
  }
}

export function saveCardQualifications(
  storage: StorageAdapter,
  qualifications: Record<string, string[]>,
): void {
  storage.setItem(
    CARD_QUALIFICATIONS_STORAGE_KEY,
    JSON.stringify(qualifications),
  );
}
