'use client';

import { TemplateCard } from '@components/admin/template-card/template-card.component';
import LoaderFullScreen from '@components/loader/loader-fullscreen';
import { Template, User } from '@data-contracts/backend/data-contracts';
import AdminLayout from '@layouts/admin-layout/admin-layout.component';
import {
  CommunicationChannel,
  updateCommunicationChannels,
  useOrgTemplates,
  useOrgTreeStore,
} from '@services/organization-service';
import { createTemplate, useTemplate } from '@services/template-service/template-service';
import { useUserStore } from '@services/user-service/user-service';
import LucideIcon from '@sk-web-gui/lucide-icon';
import { Alert, Button, Spinner, Switch } from '@sk-web-gui/react';
import { findDepartment } from '@utils/find-org-path';
import { useSnackbar } from '@utils/use-snackbar';
import Link from 'next/link';
import { useRouter, useParams } from 'next/navigation';
import React, { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useTranslation } from 'react-i18next';

const OrgTemplate: React.FC = () => {
  const { t } = useTranslation();
  const router = useRouter();
  const params = useParams<{ orgid: string }>();
  const user = useUserStore(useShallow((s) => s.user));
  const orgid = params?.orgid || '';
  const toastMessage = useSnackbar();
  const { data: orgTree } = useOrgTreeStore();

  const { setData: setTemplateData } = useTemplate('');
  const { data, loaded, setCommunicationChannels } = useOrgTemplates(Number.parseInt(orgid, 10));

  useEffect(() => {
    setTemplateData(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orgid]);

  const editable = useCallback(
    (orgId: string, user: User) => {
      const userHasOrgPermission =
        user.role === 'department_admin' && user.children.includes(Number.parseInt(orgid, 10));
      const userIsGlobalAdmin = user.role === 'global_admin';
      return userHasOrgPermission || userIsGlobalAdmin;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data, user]
  );

  const currentTemplates: Template[] = useMemo(
    () => data?.checklists.filter((template) => ['CREATED', 'ACTIVE'].includes(template.lifeCycle)) || [],
    [data]
  );

  const onCreateTemplate = () => {
    createTemplate(orgid, orgTree, user)
      .then((res) => {
        if (res?.id) {
          router.push(`/admin/templates/${orgid}/${res.id}`);
        }
      })
      .catch((e) => {
        console.error('error', e);
        toastMessage({
          position: 'bottom',
          closeable: false,
          message: t('templates:create.error'),
          status: 'error',
        });
      });
  };

  // Mail posting is decided on department level and applies to every unit below it.
  const orgNumber = Number.parseInt(orgid, 10);
  const department = useMemo(() => findDepartment(Object.values(orgTree), orgNumber), [orgTree, orgNumber]);
  const isDepartment = department?.orgId === orgNumber;
  const mailPostingActive = !!data?.communicationChannels?.includes('EMAIL');

  const [pendingMailPosting, setPendingMailPosting] = useState<{
    orgNumber: number;
    communicationChannel: CommunicationChannel;
  } | null>(null);
  const updatingMailPosting = pendingMailPosting?.orgNumber === orgNumber;
  const mailPostingChecked =
    updatingMailPosting ? pendingMailPosting.communicationChannel === 'EMAIL' : mailPostingActive;
  const mailPostingLabelId = useId();

  const onSwitchCommunicationChannel = (communicationChannel: CommunicationChannel) => {
    if (data && !pendingMailPosting) {
      const organizationName = data.organizationName;
      setPendingMailPosting({ orgNumber, communicationChannel });
      updateCommunicationChannels(orgNumber, communicationChannel)
        .then((res) => {
          if (res) {
            if (res.failed.length > 0) {
              // The department keeps its old value until every unit below it has been updated
              toastMessage({
                position: 'bottom',
                closeable: false,
                message: t('templates:mail_posting.partial_error', { count: res.failed.length }),
                status: 'error',
              });
            } else {
              setCommunicationChannels([communicationChannel]);
              toastMessage({
                position: 'bottom',
                closeable: false,
                message:
                  communicationChannel === 'EMAIL' ?
                    t('templates:mail_posting.activate_success', { org: organizationName })
                  : t('templates:mail_posting.deactivate_success', { org: organizationName }),
                status: 'success',
              });
            }
          }
        })
        .catch(() => {
          toastMessage({
            position: 'bottom',
            closeable: false,
            message: t('templates:mail_posting.activate_error'),
            status: 'error',
          });
        })
        .finally(() => setPendingMailPosting(null));
    }
  };

  return (
    <AdminLayout
      title={`${t('templates:templates_for_org', { org: data?.organizationName })} - ${t('common:title')} - ${t('common:admin')}`}
      postTitle={t('templates:templates_for_org', { org: data?.organizationName })}
      headerTitle={`${t('common:title')} - ${t('common:admin')}`}
    >
      {!data || data.organizationNumber !== orgNumber ?
        <LoaderFullScreen />
      : <div className="my-40">
          <div className="pt-40">
            <h2 className="text-h2-sm md:text-h2-md xl:text-h2-lg mb-40">{data?.organizationName}</h2>
            {loaded && (
              <div className="flex flex-wrap">
                {currentTemplates.length > 0 ?
                  currentTemplates
                    .toSorted((a, b) => b.version - a.version)
                    .map((template) => <TemplateCard orgId={orgid} template={template} key={template.id} />)
                : <div>
                    <p>{t('templates:no_org_template', { org: data?.organizationName })}</p>
                    {editable(orgid, user) ?
                      <Button
                        className="mt-40"
                        data-cy={`create-template-button`}
                        leftIcon={<LucideIcon name="plus" />}
                        onClick={onCreateTemplate}
                      >
                        {t('templates:create.title')}
                      </Button>
                    : null}
                  </div>
                }
              </div>
            )}
          </div>
          {isDepartment && editable(orgid, user) ?
            <section className="mt-40 mr-32" data-cy="communication-channel-section">
              <h3 className="text-h4-sm md:text-h4-md xl:text-h4-lg mb-16">{t('templates:mail_posting.title')}</h3>
              <Alert type="info" className="w-fit mb-16">
                <Alert.Icon />
                <Alert.Content>
                  <Alert.Content.Title>
                    {t('templates:mail_posting.activate_information', { org: data.organizationName })}
                  </Alert.Content.Title>
                </Alert.Content>
              </Alert>
              <div className="flex items-center gap-12">
                <p className="text-large m-0" id={mailPostingLabelId}>
                  {t('templates:mail_posting.activate')}
                </p>
                <Switch
                  data-cy="communication-channel-switch"
                  aria-labelledby={mailPostingLabelId}
                  checked={mailPostingChecked}
                  onChange={() => onSwitchCommunicationChannel(mailPostingActive ? 'NO_COMMUNICATION' : 'EMAIL')}
                  color="gronsta"
                  disabled={!!pendingMailPosting}
                />
                <div className="flex items-center gap-8" role="status" data-cy="communication-channel-updating">
                  {updatingMailPosting ?
                    <>
                      <Spinner size={2} aria-hidden="true" />
                      <span>{t('templates:mail_posting.updating')}</span>
                    </>
                  : null}
                </div>
              </div>
            </section>
          : null}
          {department && !isDepartment ?
            <section className="mt-40 mr-32" data-cy="communication-channel-inherited">
              <h3 className="text-h4-sm md:text-h4-md xl:text-h4-lg mb-16">{t('templates:mail_posting.title')}</h3>
              <Alert type="info" className="w-fit">
                <Alert.Icon />
                <Alert.Content>
                  <Alert.Content.Title>
                    {mailPostingActive ?
                      t('templates:mail_posting.inherited_active', { org: data.organizationName })
                    : t('templates:mail_posting.inherited_inactive', { org: data.organizationName })}{' '}
                    {t('templates:mail_posting.controlled_by')}{' '}
                    <Link className="sk-link" href={`/admin/templates/${department.orgId}`}>
                      {department.orgName}
                    </Link>
                    .
                  </Alert.Content.Title>
                </Alert.Content>
              </Alert>
            </section>
          : null}
        </div>
      }
    </AdminLayout>
  );
};

export default OrgTemplate;
