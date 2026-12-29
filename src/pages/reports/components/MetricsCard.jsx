import React from 'react';
import KPICard from 'pages/dashboard/components/KPICard';

/**
 * Metrics card for the Reports page.
 *
 * Reports used to paint its own card here, which drifted from the KPI strip on
 * the dashboard and contacts pages — different radius, a flat icon square, and
 * a generic hover shadow. It now renders the shared KPICard, so every figure in
 * the app sits on the same surface, with the same colour-matched hover glow.
 *
 * The metric shape (title / value / icon / hex iconColor / description) is
 * unchanged. A card either explains its number (`description`) or compares it
 * (`change` + `comparisonLabel`).
 */
const MetricsCard = ({
  title,
  value,
  change,
  changeType,
  comparisonLabel,
  icon,
  iconColor,
  description,
  isLoading,
}) => (
  <KPICard
    title={title}
    value={value}
    change={change}
    changeType={changeType}
    comparisonLabel={comparisonLabel}
    icon={icon}
    iconColor={iconColor}
    description={description}
    isLoading={isLoading}
  />
);

export default MetricsCard;
