'use client';

import { OrgTemplate, OrgTree } from '@data-contracts/backend/data-contracts';
import { CommunicationChannel, updateCommunicationChannels } from '@services/organization-service';
import { Alert, Spinner, Switch } from '@sk-web-gui/react';
import { useSnackbar } from '@utils/use-snackbar';
import Link from 'next/link';
import React, { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

interface MailPostingToggle {
  checked: boolean;
  updating: boolean;
  disabled: boolean;
  toggle: () => void;
}

/**
 * Turns mail posting on and off for a department and every unit below it.
 *
 * The update can take a while. The switch shows the new value right away and goes back to
 * the saved value if the update fails.
 */
export const useMailPostingToggle = (
  organization: OrgTemplate | undefined,
  onUpdated: (communicationChannels: CommunicationChannel[]) => void
): MailPostingToggle => {
  const { t } = useTranslation();
  const toastMessage = useSnackbar();
  const [pending, setPending] = useState<{ orgNumber: number; communicationChannel: CommunicationChannel } | null>(
    null
  );

  const active = !!organization?.communicationChannels?.includes('EMAIL');
  const updating = !!pending && pending.orgNumber === organization?.organizationNumber;

  const toast = (message: string, status: 'success' | 'error') =>
    toastMessage({ position: 'bottom', closeable: false, message, status });

  const toggle = async () => {
    if (!organization || pending) {
      return;
    }
    const { organizationNumber: orgNumber, organizationName: org } = organization;
    const communicationChannel: CommunicationChannel = active ? 'NO_COMMUNICATION' : 'EMAIL';
    setPending({ orgNumber, communicationChannel });
    try {
      const res = await updateCommunicationChannels(orgNumber, communicationChannel);
      const failed = res?.failed.length ?? 0;
      if (failed > 0) {
        // The department keeps its old value until every unit below it has been updated
        toast(t('templates:mail_posting.partial_error', { count: failed }), 'error');
      } else if (res) {
        onUpdated([communicationChannel]);
        const message =
          communicationChannel === 'EMAIL' ?
            t('templates:mail_posting.activate_success', { org })
          : t('templates:mail_posting.deactivate_success', { org });
        toast(message, 'success');
      }
    } catch {
      toast(t('templates:mail_posting.activate_error'), 'error');
    } finally {
      setPending(null);
    }
  };

  return {
    checked: updating ? pending.communicationChannel === 'EMAIL' : active,
    updating,
    disabled: !!pending,
    toggle,
  };
};

interface MailPostingSwitchProps {
  organizationName: string;
  toggle: MailPostingToggle;
}

export const MailPostingSwitch: React.FC<MailPostingSwitchProps> = ({ organizationName, toggle }) => {
  const { t } = useTranslation();
  const labelId = useId();

  return (
    <section className="mt-40 mr-32" data-cy="communication-channel-section">
      <h3 className="text-h4-sm md:text-h4-md xl:text-h4-lg mb-16">{t('templates:mail_posting.title')}</h3>
      <Alert type="info" className="w-fit mb-16">
        <Alert.Icon />
        <Alert.Content>
          <Alert.Content.Title>
            {t('templates:mail_posting.activate_information', { org: organizationName })}
          </Alert.Content.Title>
        </Alert.Content>
      </Alert>
      <div className="flex items-center gap-12">
        <p className="text-large m-0" id={labelId}>
          {t('templates:mail_posting.activate')}
        </p>
        <Switch
          data-cy="communication-channel-switch"
          aria-labelledby={labelId}
          checked={toggle.checked}
          onChange={toggle.toggle}
          color="gronsta"
          disabled={toggle.disabled}
        />
        <output className="flex items-center gap-8" data-cy="communication-channel-updating">
          {toggle.updating && (
            <>
              <Spinner size={2} aria-hidden="true" />
              <span>{t('templates:mail_posting.updating')}</span>
            </>
          )}
        </output>
      </div>
    </section>
  );
};

interface MailPostingInheritedProps {
  organization: OrgTemplate;
  department: OrgTree;
}

/** Shown for a unit below department level, where mail posting is decided by the department */
export const MailPostingInherited: React.FC<MailPostingInheritedProps> = ({ organization, department }) => {
  const { t } = useTranslation();
  const { organizationName: org } = organization;
  const status =
    organization.communicationChannels?.includes('EMAIL') ?
      t('templates:mail_posting.inherited_active', { org })
    : t('templates:mail_posting.inherited_inactive', { org });

  return (
    <section className="mt-40 mr-32" data-cy="communication-channel-inherited">
      <h3 className="text-h4-sm md:text-h4-md xl:text-h4-lg mb-16">{t('templates:mail_posting.title')}</h3>
      <Alert type="info" className="w-fit">
        <Alert.Icon />
        <Alert.Content>
          <Alert.Content.Title>
            {status} {t('templates:mail_posting.controlled_by')}{' '}
            <Link className="sk-link" href={`/admin/templates/${department.orgId}`}>
              {department.orgName}
            </Link>
            .
          </Alert.Content.Title>
        </Alert.Content>
      </Alert>
    </section>
  );
};
