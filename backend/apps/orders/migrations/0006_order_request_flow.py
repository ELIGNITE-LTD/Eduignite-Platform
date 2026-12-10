from django.db import migrations, models


class Migration(migrations.Migration):
    """Fields asked by the guided school account request flow. All optional, so older requests stay valid."""

    dependencies = [
        ('orders', '0005_order_school_details'),
    ]

    operations = [
        migrations.AddField(
            model_name='order',
            name='town',
            field=models.CharField(blank=True, default='', max_length=120),
        ),
        migrations.AddField(
            model_name='order',
            name='sections',
            field=models.JSONField(blank=True, default=list),
        ),
        migrations.AddField(
            model_name='order',
            name='institution_type',
            field=models.CharField(blank=True, default='', max_length=20),
        ),
        migrations.AddField(
            model_name='order',
            name='document_name',
            field=models.CharField(blank=True, default='', max_length=255),
        ),
        migrations.AddField(
            model_name='order',
            name='document_type',
            field=models.CharField(blank=True, default='', max_length=100),
        ),
        migrations.AddField(
            model_name='order',
            name='document_data',
            field=models.TextField(blank=True, default=''),
        ),
    ]
