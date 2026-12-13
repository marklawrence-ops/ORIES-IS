'use client';

import ProposalForm from '@/components/ProposalForm';
import { Alert, PageHeader } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { BRAND } from '@/lib/brand';
import { officeWork } from '@/lib/format';
import { useLookups } from '@/lib/hooks';

export default function NewProposalPage() {
    const { hasRole } = useAuth();
    const lookups = useLookups();

    return (
        <div>
            <PageHeader
                title="Submit a Proposal"
                description={`Submit your ${officeWork(lookups?.offices)} proposal for review by ${BRAND.office}. Later stages and outcomes are added as updates to this same record.`}
            />
            {hasRole('faculty', 'head') ? <ProposalForm /> : <Alert>Only faculty and heads submit records.</Alert>}
        </div>
    );
}
