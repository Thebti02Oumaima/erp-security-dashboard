# ═══════════════════════════════════════════════════════════════════════════
# Task definition — application web (Next.js)
# Les secrets arrivent DEPUIS Secrets Manager (valueFrom), jamais en clair
# dans la définition ni dans le state.
# ═══════════════════════════════════════════════════════════════════════════

locals {
  web_environment = merge(
    {
      NODE_ENV     = "production"
      PORT         = tostring(var.app_port)
      NEXTAUTH_URL = var.nextauth_url
      AI_MODE      = var.ai_mode
    },
    var.environment,
  )
}

resource "aws_ecs_task_definition" "web" {
  family                   = "${var.name_prefix}-web"
  network_mode             = "awsvpc"
  requires_compatibilities = ["FARGATE"]
  cpu                      = var.cpu
  memory                   = var.memory
  execution_role_arn       = var.execution_role_arn
  task_role_arn            = var.task_role_arn

  runtime_platform {
    operating_system_family = "LINUX"
    cpu_architecture        = "X86_64"
  }

  container_definitions = jsonencode([
    {
      name      = var.container_name
      image     = var.image_uri
      essential = true

      portMappings = [
        {
          containerPort = var.app_port
          hostPort      = var.app_port
          protocol      = "tcp"
        }
      ]

      # Variables non secrènes uniquement
      environment = [
        for k, v in local.web_environment : { name = k, value = v }
      ]

      # Secrets injectés au démarrage depuis Secrets Manager
      secrets = [
        for k, v in var.secrets : { name = k, valueFrom = v }
      ]

      logConfiguration = {
        logDriver = "awslogs"
        options = {
          "awslogs-group"         = aws_cloudwatch_log_group.web.name
          "awslogs-region"        = data.aws_region.current.name
          "awslogs-stream-prefix" = "web"
        }
      }

      healthCheck = {
        command     = ["CMD-SHELL", "wget -qO- http://127.0.0.1:${var.app_port}/api/health || exit 1"]
        interval    = 30
        timeout     = 5
        retries     = 3
        startPeriod = 60
      }

      # Exécution non-root (l'image définit déjà USER app : 1001)
      user = "1001:1001"

      # readonlyRootFilesystem = false : Next.js écrit dans .next/cache
      # (le répertoire est possédé par app:app dans l'image)
      readonlyRootFilesystem = false
    }
  ])

  tags = merge(var.tags, { Name = "${var.name_prefix}-web" })
}

# ═══════════════════════════════════════════════════════════════════════════
# Service applicatif
# ═══════════════════════════════════════════════════════════════════════════

resource "aws_ecs_service" "web" {
  name             = "${var.name_prefix}-web"
  cluster          = aws_ecs_cluster.this.id
  task_definition  = aws_ecs_task_definition.web.arn
  desired_count    = var.desired_count
  launch_type      = "FARGATE"
  platform_version = "LATEST"

  # Sous-réseaux PRIVÉS : la tâche n'a jamais d'IP publique
  network_configuration {
    subnets          = var.private_subnet_ids
    security_groups  = [var.app_sg_id]
    assign_public_ip = false
  }

  load_balancer {
    target_group_arn = aws_lb_target_group.web.arn
    container_name   = var.container_name
    container_port   = var.app_port
  }

  health_check_grace_period_seconds = 90
  enable_execute_command            = true

  deployment_minimum_healthy_percent = 50
  deployment_maximum_percent         = 200

  # Rollback automatique si le déploiement devient unhealthy
  deployment_circuit_breaker {
    enable   = true
    rollback = true
  }

  depends_on = [aws_lb_listener.http]

  tags = merge(var.tags, { Name = "${var.name_prefix}-web" })

  lifecycle {
    # La capacité est pilotée par l'autoscaling (ou manuellement via
    # `aws ecs update-service`), pas par Terraform après la création.
    ignore_changes = [desired_count]
  }
}

# ═══════════════════════════════════════════════════════════════════════════
# Autoscaling horizontal (optionnel)
# ═══════════════════════════════════════════════════════════════════════════

resource "aws_appautoscaling_target" "web" {
  count = var.enable_autoscaling ? 1 : 0

  max_capacity       = var.max_capacity
  min_capacity       = var.min_capacity
  resource_id        = "service/${aws_ecs_cluster.this.name}/${aws_ecs_service.web.name}"
  scalable_dimension = "ecs:service:DesiredCount"
  service_namespace  = "ecs"
}

resource "aws_appautoscaling_policy" "web_cpu" {
  count = var.enable_autoscaling ? 1 : 0

  name               = "${var.name_prefix}-web-cpu-scaling"
  policy_type        = "TargetTrackingScaling"
  resource_id        = aws_appautoscaling_target.web[0].resource_id
  scalable_dimension = aws_appautoscaling_target.web[0].scalable_dimension
  service_namespace  = aws_appautoscaling_target.web[0].service_namespace

  target_tracking_scaling_policy_configuration {
    target_value       = 70.0
    scale_in_cooldown  = 60
    scale_out_cooldown = 60

    predefined_metric_specification {
      predefined_metric_type = "ECSServiceAverageCPUUtilization"
    }
  }
}

# ═══════════════════════════════════════════════════════════════════════════
# n8n (optionnel) — derrière un ALB INTERNE, jamais exposé à Internet
# ═══════════════════════════════════════════════════════════════════════════

resource "aws_lb" "n8n" {
  count = var.enable_n8n ? 1 : 0

  name               = "${var.name_prefix}-n8n-alb"
  internal           = true
  load_balancer_type = "application"
  security_groups    = [var.alb_sg_id]
  subnets            = var.private_subnet_ids

  drop_invalid_header_fields = true
  enable_deletion_protection = false

  tags = merge(var.tags, { Name = "${var.name_prefix}-n8n-alb" })
}

resource "aws_lb_target_group" "n8n" {
  count = var.enable_n8n ? 1 : 0

  name_prefix = "n8n"
  port        = 5678
  protocol    = "HTTP"
  vpc_id      = var.vpc_id
  target_type = "ip"

  health_check {
    enabled  = true
    path     = "/healthz"
    port     = "traffic-port"
    protocol = "HTTP"
    matcher  = "200"
    interval = 30
    timeout  = 5
  }

  tags = merge(var.tags, { Name = "${var.name_prefix}-n8n-tg" })

  lifecycle {
    create_before_destroy = true
  }
}

resource "aws_lb_listener" "n8n" {
  count = var.enable_n8n ? 1 : 0

  load_balancer_arn = aws_lb.n8n[0].arn
  port              = 5678
  protocol          = "HTTP"

  default_action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.n8n[0].arn
  }
}

resource "aws_ecs_task_definition" "n8n" {
  count = var.enable_n8n ? 1 : 0

  family                   = "${var.name_prefix}-n8n"
  network_mode             = "awsvpc"
  requires_compatibilities = ["FARGATE"]
  cpu                      = var.n8n_cpu
  memory                   = var.n8n_memory
  execution_role_arn       = var.execution_role_arn
  task_role_arn            = var.task_role_arn

  runtime_platform {
    operating_system_family = "LINUX"
    cpu_architecture        = "X86_64"
  }

  container_definitions = jsonencode([
    {
      name      = "n8n"
      image     = var.n8n_image
      essential = true

      portMappings = [
        { containerPort = 5678, hostPort = 5678, protocol = "tcp" }
      ]

      environment = [
        for k, v in var.n8n_environment : { name = k, value = v }
      ]

      secrets = [
        for k, v in var.n8n_secrets : { name = k, valueFrom = v }
      ]

      logConfiguration = {
        logDriver = "awslogs"
        options = {
          "awslogs-group"         = aws_cloudwatch_log_group.n8n[0].name
          "awslogs-region"        = data.aws_region.current.name
          "awslogs-stream-prefix" = "n8n"
        }
      }
    }
  ])

  tags = var.tags
}

resource "aws_ecs_service" "n8n" {
  count = var.enable_n8n ? 1 : 0

  name             = "${var.name_prefix}-n8n"
  cluster          = aws_ecs_cluster.this.id
  task_definition  = aws_ecs_task_definition.n8n[0].arn
  desired_count    = var.n8n_desired_count
  launch_type      = "FARGATE"
  platform_version = "LATEST"

  network_configuration {
    subnets          = var.private_subnet_ids
    security_groups  = [var.app_sg_id]
    assign_public_ip = false
  }

  load_balancer {
    target_group_arn = aws_lb_target_group.n8n[0].arn
    container_name   = "n8n"
    container_port   = 5678
  }

  health_check_grace_period_seconds = 120
  enable_execute_command            = true

  deployment_circuit_breaker {
    enable   = true
    rollback = true
  }

  depends_on = [aws_lb_listener.n8n]

  tags = merge(var.tags, { Name = "${var.name_prefix}-n8n" })
}

# ═══════════════════════════════════════════════════════════════════════════
# Générateur de logs simulés (optionnel) — sans accès externe
# ═══════════════════════════════════════════════════════════════════════════

resource "aws_ecs_task_definition" "log_generator" {
  count = var.enable_log_generator ? 1 : 0

  family                   = "${var.name_prefix}-log-generator"
  network_mode             = "awsvpc"
  requires_compatibilities = ["FARGATE"]
  cpu                      = "256"
  memory                   = "512"
  execution_role_arn       = var.execution_role_arn
  task_role_arn            = var.task_role_arn

  runtime_platform {
    operating_system_family = "LINUX"
    cpu_architecture        = "X86_64"
  }

  container_definitions = jsonencode([
    {
      name      = "log-generator"
      image     = var.log_generator_image
      essential = true

      environment = [
        for k, v in var.log_generator_environment : { name = k, value = v }
      ]

      secrets = [
        for k, v in var.log_generator_secrets : { name = k, valueFrom = v }
      ]

      logConfiguration = {
        logDriver = "awslogs"
        options = {
          "awslogs-group"         = aws_cloudwatch_log_group.log_generator[0].name
          "awslogs-region"        = data.aws_region.current.name
          "awslogs-stream-prefix" = "log-generator"
        }
      }
    }
  ])

  tags = var.tags
}

resource "aws_ecs_service" "log_generator" {
  count = var.enable_log_generator ? 1 : 0

  name             = "${var.name_prefix}-log-generator"
  cluster          = aws_ecs_cluster.this.id
  task_definition  = aws_ecs_task_definition.log_generator[0].arn
  desired_count    = var.log_generator_desired_count
  launch_type      = "FARGATE"
  platform_version = "LATEST"

  network_configuration {
    subnets          = var.private_subnet_ids
    security_groups  = [var.app_sg_id]
    assign_public_ip = false
  }

  enable_execute_command = true

  tags = merge(var.tags, { Name = "${var.name_prefix}-log-generator" })
}
