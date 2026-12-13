<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Casts\Attribute;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Laravel\Sanctum\HasApiTokens;

class User extends Authenticatable
{
    use HasApiTokens, HasFactory, Notifiable;

    // Operational users who submit their own records
    public const SUBMITTERS = ['faculty', 'head'];

    // Users whose role carries no write access to project records
    public const VIEWERS = ['vp', 'oup'];

    public const ROLES = ['faculty', 'head', 'staff', 'director', 'vp', 'oup'];

    // Every office the code supports; offices() lists the ones this installation has enabled
    public const OFFICES = ['research', 'innovation', 'extension'];

    /**
     * The ORIES offices enabled in config('ories.offices'), in their standard order.
     *
     * @return list<string>
     */
    public static function offices(): array
    {
        $enabled = array_values(array_intersect(self::OFFICES, (array) config('ories.offices')));

        return $enabled ?: ['research'];
    }

    /**
     * Whether the Vice President for ORIES may assign office targets (the floor offices can only raise).
     */
    public function canAssignTargets(): bool
    {
        return $this->hasRole('vp');
    }

    /**
     * Office staff and directors set their own office's targets; staff without an office set any office's.
     */
    public function canSetOfficeTargets(string $office): bool
    {
        return $this->hasRole('staff', 'director') && ($this->office === null || $this->office === $office);
    }

    protected $fillable = [
        'name',
        'email',
        'password',
        'role',
        'employee_type',
        'office',
        'position',
        'campus_id',
        'unit_id',
        'status',
    ];

    protected $hidden = [
        'password',
        'remember_token',
        // Served by /dashboard/layout, not with every account
        'dashboard_layout',
    ];

    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'password' => 'hashed',
            'dashboard_layout' => 'array',
        ];
    }

    public function campus(): BelongsTo
    {
        return $this->belongsTo(Campus::class);
    }

    public function unit(): BelongsTo
    {
        return $this->belongsTo(Unit::class);
    }

    public function ledProjects(): HasMany
    {
        return $this->hasMany(Project::class, 'lead_id');
    }

    public function memberships(): HasMany
    {
        return $this->hasMany(ProjectMember::class);
    }

    public function notifications(): HasMany
    {
        return $this->hasMany(Notification::class);
    }

    public function hasRole(string ...$roles): bool
    {
        return in_array($this->role, $roles, true);
    }

    public function canSubmit(): bool
    {
        return $this->hasRole(...self::SUBMITTERS);
    }

    /**
     * Staff and directors verify updates for their own office; staff without an office verify all.
     */
    public function canVerify(string $office): bool
    {
        if (! $this->hasRole('staff', 'director')) {
            return false;
        }

        return $this->office === null || $this->office === $office;
    }

    /**
     * The office director, the Vice President, and the system administrator issue certificates.
     */
    public function canIssueCertificates(?string $office = null): bool
    {
        if ($this->hasRole('vp') || $this->canManageUsers()) {
            return true;
        }

        return $this->hasRole('director') && ($this->office === null || $office === null || $this->office === $office);
    }

    /**
     * Only the technical staff (staff not assigned to one office) administer accounts.
     */
    public function canManageUsers(): bool
    {
        return $this->hasRole('staff') && $this->office === null;
    }

    public function scopeAdministrators(Builder $query): Builder
    {
        return $query->where('role', 'staff')->whereNull('office')->where('status', 'active');
    }

    // Emails are stored lowercase so sign-in and uniqueness ignore letter case
    protected function email(): Attribute
    {
        return Attribute::make(set: fn (?string $value) => $value === null ? null : mb_strtolower(trim($value)));
    }
}
