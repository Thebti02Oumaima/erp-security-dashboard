output "vpc_id" {
  description = "ID de la VPC"
  value       = aws_vpc.this.id
}

output "vpc_cidr" {
  description = "Bloc CIDR de la VPC"
  value       = aws_vpc.this.cidr_block
}

output "public_subnet_ids" {
  description = "IDs des sous-réseaux publics (ALB)"
  value       = aws_subnet.public[*].id
}

output "app_subnet_ids" {
  description = "IDs des sous-réseaux privés applicatifs (ECS)"
  value       = aws_subnet.app[*].id
}

output "data_subnet_ids" {
  description = "IDs des sous-réseaux privés de données (RDS)"
  value       = aws_subnet.data[*].id
}

output "nat_gateway_ids" {
  description = "IDs des NAT Gateways"
  value       = aws_nat_gateway.this[*].id
}

output "availability_zones" {
  description = "Zones de disponibilité utilisées"
  value       = local.azs
}

output "flow_log_group_name" {
  description = "Nom du groupe de logs CloudWatch des Flow Logs"
  value       = try(aws_cloudwatch_log_group.flow_logs[0].name, null)
}

output "network_acl_ids" {
  description = "IDs des Network ACLs créées"
  value = {
    public = aws_network_acl.public.id
    app    = aws_network_acl.app.id
    data   = aws_network_acl.data.id
  }
}
