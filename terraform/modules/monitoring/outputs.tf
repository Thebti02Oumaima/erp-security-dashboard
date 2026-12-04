output "trail_arn" {
  description = "ARN du trail CloudTrail"
  value       = aws_cloudtrail.this.arn
}

output "trail_bucket" {
  description = "Bucket S3 contenant les journaux d'audit"
  value       = aws_s3_bucket.trail.id
}

output "trail_log_group_name" {
  description = "Groupe CloudWatch des événements CloudTrail"
  value       = aws_cloudwatch_log_group.trail.name
}

output "alerts_topic_arn" {
  description = "ARN du topic SNS des alertes de sécurité"
  value       = aws_sns_topic.alerts.arn
}

output "security_alarm_names" {
  description = "Noms des alarmes de sécurité"
  value       = [for k, a in aws_cloudwatch_metric_alarm.security : a.alarm_name]
}
