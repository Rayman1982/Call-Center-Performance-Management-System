<?php

namespace App\Traits;

/**
 * Trait AuditTrait
 * 
 * هذا الـ Trait مصمم ليتم استخدامه داخل الـ Models في PHP (مثل Laravel Eloquent)
 * ليقوم بتسجيل أي عملية تغيير تلقائياً في جدول audit_log.
 */
trait AuditTrait
{
    public static function bootAuditTrait()
    {
        // عند إنشاء سجل جديد
        static::created(function ($model) {
            static::logAction('INSERT', $model);
        });

        // عند تحديث سجل موجود
        static::updated(function ($model) {
            static::logAction('UPDATE', $model);
        });

        // عند حذف سجل
        static::deleted(function ($model) {
            static::logAction('DELETE', $model);
        });
    }

    /**
     * دالة تسجيل الحركة في قاعدة البيانات
     */
    protected static function logAction($action, $model)
    {
        $userId = auth()->id() ?? null; // معرف المستخدم الحالي من الجلسة
        
        $oldValue = null;
        $newValue = null;

        if ($action === 'UPDATE') {
            // جلب الحقول التي تغيرت فقط لتقليل حجم البيانات
            $oldValue = json_encode(array_intersect_key($model->getOriginal(), $model->getDirty()));
            $newValue = json_encode($model->getDirty());
        } elseif ($action === 'INSERT') {
            $newValue = json_encode($model->getAttributes());
        } elseif ($action === 'DELETE') {
            $oldValue = json_encode($model->getOriginal());
        }

        // إدخال البيانات في جدول audit_log
        \DB::table('audit_log')->insert([
            'user_id'    => $userId,
            'action'     => $action,
            'table_name' => $model->getTable(),
            'record_id'  => $model->id,
            'old_value'  => $oldValue,
            'new_value'  => $newValue,
            'ip_address' => request()->ip(),
            'timestamp'  => now(),
        ]);
    }
}

/**
 * مثال على كيفية الاستخدام في الـ Model:
 * 
 * class Employee extends Model {
 *    use AuditTrait;
 *    // ...
 * }
 */
