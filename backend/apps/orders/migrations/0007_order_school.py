from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    """Links a school account request to the school created from it. Nullable, so every existing request stays valid."""

    dependencies = [
        ('orders', '0006_order_request_flow'),
        ('schools', '0036_application_reply'),
    ]

    operations = [
        migrations.AddField(
            model_name='order',
            name='school',
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name='account_requests',
                to='schools.school',
            ),
        ),
    ]
